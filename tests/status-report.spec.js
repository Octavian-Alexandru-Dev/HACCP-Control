import { test, expect } from "@playwright/test";
import {
  buildStatusReport, buildStatusReceipt, reportWindowStart, RECEIPT_COLUMNS,
} from "../src/core/statusReport.js";

// Stato dei registri (resoconto in Home e scontrino della cassa): logica
// pura, senza browser. Lunedì 30/11/2026 alle 10:00; periodo = 31/10–29/11.
// Piano di prova: temperature in apertura e chiusura (un apparecchio),
// check-list d'inizio lavoro ogni giorno, pulizia della cappa ogni
// settimana (il mercoledì).
const NOW = new Date(2026, 10, 30, 10, 0);
const day = (d, m = 10, h = 12, min = 0) => new Date(2026, m, d, h, min);

const controls = [
  { id: "t", title: "Temperature frigo", register: "temperature", frequency: { type: "giornaliera", moments: ["apertura", "chiusura"] } },
  { id: "cl", title: "Check-list inizio lavoro", register: "inizio-lavoro", frequency: { type: "giornaliera", moments: ["apertura"] } },
  { id: "cappa", title: "Pulizia cappa", register: "pulizie", cleaningTaskId: "task-cappa", frequency: { type: "settimanale" } },
];
const equipment = [{ id: "e1", name: "Cella 1", active: true }];
const customLabels = { "inizio-lavoro": "Check-list inizio lavoro" };

// Registrazioni complete da reportWindowStart a ieri, tranne ciò che
// `skip(date, what)` esclude.
function records(skip = () => false, until = day(29)) {
  const tempLogs = [];
  const entries = [];
  const cleaningLogs = [];
  for (let d = new Date(reportWindowStart(NOW)); d <= until; d.setDate(d.getDate() + 1)) {
    const y = d.getFullYear(), m = d.getMonth(), dd = d.getDate();
    if (!skip(d, "t10")) tempLogs.push({ id: `t10-${m}-${dd}`, equipmentId: "e1", slot: "ore-10", value: 3, recordedAt: new Date(y, m, dd, 10, 5) });
    if (!skip(d, "t21")) tempLogs.push({ id: `t21-${m}-${dd}`, equipmentId: "e1", slot: "ore-21", value: 3, recordedAt: new Date(y, m, dd, 21, 5) });
    if (!skip(d, "cl")) entries.push({ id: `cl-${m}-${dd}`, registerType: "inizio-lavoro", controlId: "cl", recordedAt: new Date(y, m, dd, 10, 10) });
    if (d.getDay() === 3 && !skip(d, "cappa")) cleaningLogs.push({ id: `c-${m}-${dd}`, taskId: "task-cappa", recordedAt: new Date(y, m, dd, 16, 0) });
  }
  return { tempLogs, entries, cleaningLogs };
}

const report = (data, extra = {}) => buildStatusReport({ controls, equipment, customLabels, now: NOW, ...data, ...extra });
const same = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

function hasLine(text, re) {
  expect(text.some((t) => re.test(t)), `nessuna riga ${re}:\n${text.join("\n")}`).toBe(true);
}

function expectPrintable(lines) {
  for (const l of lines) {
    if (l.cow) continue;
    expect(l.text.length, `riga troppo lunga: "${l.text}"`).toBeLessThanOrEqual(l.double ? RECEIPT_COLUMNS / 2 : RECEIPT_COLUMNS);
    // Nessuna parola di "ritardo" (regola del calendario) né commenti.
    expect(l.text).not.toMatch(/ritard|saltat|brav|grazie/i);
  }
}

test.describe("Stato dei registri: logica", () => {
  test("le registrazioni si leggono dall'inizio della settimana o del mese del primo giorno", () => {
    expect(reportWindowStart(NOW)).toEqual(new Date(2026, 9, 1)); // 31/10 → 1 ottobre
  });

  test("tutto compilato: mucca felice, 30 giorni su 30", () => {
    const r = report(records());
    expect(r.mood).toBe("happy");
    expect(r.completeDays).toBe(30);
    expect(r.missing).toEqual([]);
    expect(r.emptyDays).toEqual([]);
    expect(r.period.from).toEqual(day(31, 9, 0));
    expect(r.period.to).toEqual(day(29, 10, 0));
    expect(r.yesterday).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: "Temperature", done: 2, total: 2 }),
      expect.objectContaining({ label: "Check-list inizio lavoro", done: 1, total: 1 }),
    ]));

    const lines = buildStatusReceipt(r, { establishment: "Masseria di prova", appUrl: "haccp.example.it" });
    expectPrintable(lines);
    const text = lines.map((l) => l.text || "");
    expect(lines.find((l) => l.cow)).toEqual({ cow: "happy" });
    expect(lines.find((l) => l.double).text).toBe("TUTTO COMPILATO");
    expect(text.some((t) => t.includes("MASSERIA DI PROVA"))).toBe(true);
    expect(lines.find((l) => l.inverse).text.trim()).toBe("TUTTO COMPILATO: 30 GIORNI SU 30");
    expect(text.some((t) => t.includes("haccp.example.it"))).toBe(true);
    expect(text.some((t) => t.includes("DOCUMENTO INTERNO"))).toBe(true);
  });

  test("voci mancanti: elenco con le date, mucca triste solo se mancano negli ultimi 7 giorni", () => {
    const skipped = [day(7), day(29)];
    const r = report(records((d, what) => what === "t21" && skipped.some((s) => same(s, d))));
    expect(r.mood).toBe("sad");
    expect(r.completeDays).toBe(28);
    expect(r.missing).toHaveLength(1);
    expect(r.missing[0]).toMatchObject({ label: "Temperature ore 21", register: "temperature", moment: "chiusura", kind: "day" });
    expect(r.missing[0].dates).toEqual([day(7, 10, 0), day(29, 10, 0)]);
    expect(r.missingRecent[0].dates).toEqual([day(29, 10, 0)]);
    expect(r.days.find((d) => same(d.date, day(7)))).toMatchObject({ anyRecord: true, complete: false });

    const lines = buildStatusReceipt(r);
    expectPrintable(lines);
    const text = lines.map((l) => l.text || "");
    expect(lines.find((l) => l.cow)).toEqual({ cow: "sad" });
    expect(lines.find((l) => l.double).text).toBe("1 VOCE DA FARE");
    hasLine(text, /^\[ \] Temperature ore 21 +29\/11$/);
    hasLine(text, /^Giorni con tutto compilato +28 su 30$/);
    hasLine(text, /^\[ \] Temperature ore 21 +2 volte$/);
    expect(text).toContain("    07/11, 29/11");

    // La stessa voce mancante solo tre settimane fa: resta nel resoconto,
    // ma la mucca è felice.
    const old = report(records((d, what) => what === "t21" && same(d, day(7))));
    expect(old.mood).toBe("happy");
    expect(old.missing).toHaveLength(1);
    expect(old.missingRecent).toEqual([]);
  });

  test("una non conformità aperta rende la mucca triste e finisce sullo scontrino", () => {
    const openNc = [{ id: "nc1", registerType: "nonconformita", recordedAt: day(28, 10, 9), values: { area: "Frigo bar", description: "7,5 °C", status: "aperta" } }];
    const r = report(records(), { openNc });
    expect(r.mood).toBe("sad");
    const lines = buildStatusReceipt(r);
    expectPrintable(lines);
    const text = lines.map((l) => l.text || "");
    expect(lines.find((l) => l.double).text).toBe("1 VOCE DA FARE");
    hasLine(text, /^\[ \] Non conformità aperta +28\/11$/);
    expect(text).toContain("    Frigo bar - 7,5 °C");
  });

  test("un giorno senza nessuna registrazione si conta a parte, non in cosa manca", () => {
    const r = report(records((d) => same(d, day(16))));
    expect(r.emptyDays).toEqual([day(16, 10, 0)]);
    expect(r.missing).toEqual([]);
    expect(r.completeDays).toBe(29);
    expect(r.mood).toBe("happy");
    const text = buildStatusReceipt(r).map((l) => l.text || "");
    hasLine(text, /^Giorni senza nessuna voce +1$/);
    expect(text).toContain("    16/11");
  });

  test("un controllo settimanale si valuta a fine settimana", () => {
    const r = report(records((d, what) => what === "cappa" && same(d, day(11))));
    expect(r.missing).toHaveLength(1);
    expect(r.missing[0]).toMatchObject({ label: "Pulizia cappa", kind: "week" });
    expect(r.missing[0].dates).toEqual([day(9, 10, 0)]); // settimana del 9/11
    expect(r.days.find((d) => same(d.date, day(15)))).toMatchObject({ complete: false }); // domenica
    expect(r.days.find((d) => same(d.date, day(14)))).toMatchObject({ complete: true });
    const text = buildStatusReceipt(r).map((l) => l.text || "");
    hasLine(text, /^\[ \] Pulizia cappa +1 sett\.$/);
    expect(text).toContain("    sett. del 09/11");
  });

  test("registro fermo da più di 7 giorni: mucca disperata con la data dell'ultima voce", () => {
    const r = report(records((d, what) => what.startsWith("t") && d > day(19, 10, 23)));
    expect(r.mood).toBe("worst");
    expect(r.stalled).toEqual([expect.objectContaining({ register: "temperature", label: "Temperature", days: 11 })]);
    const lines = buildStatusReceipt(r);
    expectPrintable(lines);
    const text = lines.map((l) => l.text || "");
    expect(lines.find((l) => l.cow)).toEqual({ cow: "worst" });
    expect(lines.find((l) => l.double).text).toBe("REGISTRI FERMI");
    expect(lines.find((l) => l.inverse).text.trim()).toBe("FERMI DA PIÙ DI 7 GIORNI");
    hasLine(text, /^\[ \] Temperature +19\/11 \(11 gg\)$/);
  });

  test("nessuna registrazione: tutti i giorni vuoti, registri fermi senza data", () => {
    const r = report({ tempLogs: [], entries: [], cleaningLogs: [] });
    expect(r.emptyDays).toHaveLength(30);
    expect(r.completeDays).toBe(0);
    expect(r.mood).toBe("worst");
    expect(r.stalled.map((s) => s.last)).toEqual([null, null]);
    const lines = buildStatusReceipt(r);
    expectPrintable(lines);
    hasLine(lines.map((l) => l.text || ""), /^\[ \] Temperature +nessuna$/);
  });

  test("testi lunghi del piano vengono tagliati a 42 colonne", () => {
    const long = [{ ...controls[1], id: "x", title: "Controllo con un titolo davvero lunghissimo che non entra nella riga", register: "x" }];
    const r = buildStatusReport({ controls: long, equipment, now: NOW, entries: [{ registerType: "x", recordedAt: day(3) }] });
    expectPrintable(buildStatusReceipt(r, { establishment: "Un nome del locale molto più lungo di quarantadue caratteri" }));
  });
});

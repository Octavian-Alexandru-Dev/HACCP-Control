// Allarmi push dei registri HACCP ai responsabili (logica pura, niente
// Firebase né React). Il testo nasce dal resoconto di statusReport.js: la
// stessa fonte della Home e dello scontrino della cassa, solo dati
// oggettivi, mai "ritardo".
//
// Li manda scripts/push-alarms.js, a mano o programmato dal workflow
// .github/workflows/push-alarms.yml:
//  - mattina (ore 10): cosa è rimasto da fare ieri, registri fermi, non
//    conformità aperte;
//  - sera (ore 21): cosa resta da fare oggi prima di chiudere;
//  - stato (a richiesta): ultimi 7 giorni, sempre, anche se è tutto a posto;
//  - prova (a richiesta): per controllare che i telefoni le ricevano.
// Mattina e sera partono solo se manca qualcosa.

export const ALARM_HOURS = { mattina: 10, sera: 21 }; // ora di Roma
export const ALARM_MODES = ["mattina", "sera", "stato", "prova"];
const MAX_LABELS = 4;

const pad = (n) => String(n).padStart(2, "0");
export const romeDayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const sameDay = (a, b) => a && b && dayStart(a).getTime() === dayStart(b).getTime();
const startOfWeek = (d) => { const s = dayStart(d); s.setDate(s.getDate() - ((s.getDay() + 6) % 7)); return s; };
const startOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);

// Programmazione: con l'esecuzione automatica il workflow parte in due
// orari UTC (ora solare e legale) e qui si sceglie quale allarme tocca
// all'ora di Roma; nessuno se l'ora non è quella di un allarme.
export function dueMode(now) {
  const hour = now.getHours();
  return Object.keys(ALARM_HOURS).find((mode) => ALARM_HOURS[mode] === hour) || null;
}

// "Temperature ore 10, Pulizia cappa e altre 3"
export function listLabels(labels, max = MAX_LABELS) {
  const unique = [...new Set(labels)];
  if (unique.length <= max) return unique.join(", ");
  return `${unique.slice(0, max).join(", ")} e altre ${unique.length - max}`;
}

const voices = (n) => (n === 1 ? "1 voce" : `${n} voci`);

/**
 * @param {object} report buildStatusReport(...)
 * @param {"mattina"|"sera"|"stato"|"prova"} mode
 * @returns {{ title, body, tag, url } | null} null = niente da mandare
 */
export function buildAlarm(report, mode, { appUrl = "" } = {}) {
  const url = appUrl || "/";
  const tag = `haccp-${mode}`;
  const extra = [];
  if (report.stalled.length) extra.push(`Senza voci da più di 7 giorni: ${listLabels(report.stalled.map((s) => s.label))}.`);
  if (report.openNc.length) extra.push(`Non conformità aperte: ${report.openNc.length}.`);

  if (mode === "prova") {
    return { title: "HACCP · notifica di prova", body: "Gli allarmi dei registri arrivano su questo dispositivo.", tag, url };
  }

  if (mode === "mattina") {
    const yesterday = new Date(dayStart(report.now).getTime() - 86400000);
    const empty = report.emptyDays.some((d) => sameDay(d, yesterday));
    const periodEnd = (m) => (m.kind === "week" && yesterday.getDay() === 0 && m.dates.some((d) => sameDay(d, startOfWeek(yesterday))))
      || (m.kind === "month" && new Date(yesterday.getTime() + 86400000).getDate() === 1 && m.dates.some((d) => sameDay(d, startOfMonth(yesterday))));
    const missed = report.missing.filter((m) => (m.kind === "day" && m.dates.some((d) => sameDay(d, yesterday))) || periodEnd(m));
    if (!empty && missed.length === 0 && extra.length === 0) return null;
    const title = empty
      ? "HACCP · ieri nessuna registrazione"
      : missed.length ? `HACCP · ieri da fare: ${voices(missed.length)}` : "HACCP · da controllare";
    const lines = [];
    if (empty) lines.push("Nessuna voce nei registri ieri (se il locale era chiuso, nessun problema).");
    else if (missed.length) lines.push(`${listLabels(missed.map((m) => m.label))}.`);
    return { title, body: [...lines, ...extra].join("\n"), tag, url };
  }

  if (mode === "sera") {
    const pending = report.todayPending.filter((p) => p.period === "giorno");
    if (pending.length === 0) return null;
    return {
      title: `HACCP · oggi ancora da fare: ${voices(pending.length)}`,
      body: `${listLabels(pending.map((p) => p.label))}.`,
      tag,
      url,
    };
  }

  // stato
  const n = report.missingRecent.length;
  const title = n ? `HACCP · ultimi 7 giorni: ${voices(n)} da compilare` : "HACCP · ultimi 7 giorni: tutto compilato";
  const lines = [n ? `${listLabels(report.missingRecent.map((m) => m.label))}.` : `Ultimi 30 giorni: completi ${report.completeDays} su ${report.period.days}.`];
  return { title, body: [...lines, ...extra].join("\n"), tag, url };
}

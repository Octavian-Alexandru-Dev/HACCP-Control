import { test, expect } from "@playwright/test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_ADMIN, TEST_OPERATOR } from "./test-env";
import { uidOf, setPushTokenAsOwner, listAsOwner, clearAsOwner, ownerDocExists } from "./firestore-cleanup";
import { buildAlarm, dueMode, listLabels, ALARM_HOURS } from "../src/core/pushAlarms.js";
import { buildStatusReport } from "../src/core/statusReport.js";

// Allarmi push dei registri ai responsabili: testo (core/pushAlarms.js),
// script che li manda (scripts/push-alarms.js, contro l'emulatore con
// l'invio simulato) e attivazione del dispositivo in Impostazioni →
// Notifiche (token finto nell'emulatore, service worker vero).
const run = promisify(execFile);
// Chromium "headless" nuovo: quello classico (headless shell) nega sempre il
// permesso delle notifiche.
test.use({ channel: "chromium" });
const d = (day, h = 12, m = 0) => new Date(2026, 11, day, h, m); // dicembre 2026; 1 = martedì

const emptyReport = (now, extra = {}) => ({
  now, emptyDays: [], missing: [], missingRecent: [], stalled: [], openNc: [], todayPending: [],
  completeDays: 30, period: { days: 30 }, ...extra,
});

test.describe("Allarmi: testo", () => {
  test("quando partono: alle 10 la mattina, alle 21 la sera, altrimenti niente", () => {
    expect(ALARM_HOURS).toEqual({ mattina: 10, sera: 21 });
    expect(dueMode(d(2, 10, 0))).toBe("mattina");
    expect(dueMode(d(2, 10, 47))).toBe("mattina"); // esecuzione programmata in ritardo di qualche minuto
    expect(dueMode(d(2, 21, 30))).toBe("sera");
    expect(dueMode(d(2, 9, 0))).toBeNull();
    expect(dueMode(d(2, 22, 0))).toBeNull();
  });

  test("mattina: cosa è rimasto da fare ieri, registri fermi e non conformità; niente se è tutto a posto", () => {
    const now = d(3, 10);
    const yesterday = d(2, 0);
    expect(buildAlarm(emptyReport(now), "mattina")).toBeNull();

    const report = emptyReport(now, {
      missing: [
        { label: "Temperature ore 21", kind: "day", dates: [yesterday] },
        { label: "Pulizia cappa", kind: "day", dates: [d(1, 0)] }, // l'altro ieri: non è di ieri
        { label: "Check-list inizio lavoro", kind: "day", dates: [d(1, 0), yesterday] },
      ],
      stalled: [{ label: "Olio di frittura" }],
      openNc: [{ id: "nc1" }],
    });
    const alarm = buildAlarm(report, "mattina", { appUrl: "https://haccp.example.it/" });
    expect(alarm.title).toBe("HACCP · ieri da fare: 2 voci");
    expect(alarm.body).toBe("Temperature ore 21, Check-list inizio lavoro.\nSenza voci da più di 7 giorni: Olio di frittura.\nNon conformità aperte: 1.");
    expect(alarm.url).toBe("https://haccp.example.it/");
    expect(alarm.tag).toBe("haccp-mattina");

    // Ieri nessuna registrazione: lo dice, senza dare per scontato che fosse aperto.
    const empty = buildAlarm(emptyReport(now, { emptyDays: [yesterday] }), "mattina");
    expect(empty.title).toBe("HACCP · ieri nessuna registrazione");
    expect(empty.body).toContain("se il locale era chiuso");
  });

  test("sera: solo le voci di oggi ancora da fare; stato e prova partono sempre", () => {
    const now = d(2, 21, 30);
    expect(buildAlarm(emptyReport(now), "sera")).toBeNull();
    const sera = buildAlarm(emptyReport(now, {
      todayPending: [
        { label: "Temperature ore 21", period: "giorno", left: 3 },
        { label: "Infestanti", period: "settimana", left: 1 }, // c'è tempo fino a domenica
      ],
    }), "sera");
    expect(sera).toEqual({ title: "HACCP · oggi ancora da fare: 1 voce", body: "Temperature ore 21.", tag: "haccp-sera", url: "/" });

    expect(buildAlarm(emptyReport(now), "stato").title).toBe("HACCP · ultimi 7 giorni: tutto compilato");
    expect(buildAlarm(emptyReport(now, { missingRecent: [{ label: "A" }, { label: "B" }] }), "stato").title)
      .toBe("HACCP · ultimi 7 giorni: 2 voci da compilare");
    expect(buildAlarm(emptyReport(now), "prova").title).toBe("HACCP · notifica di prova");
    expect(listLabels(["a", "b", "c", "d", "e", "f"])).toBe("a, b, c, d e altre 2");
  });

  test("dal resoconto vero: la sera elenca le fasce delle temperature non ancora fatte, mai «ritardo»", () => {
    const controls = [{ id: "t", title: "Temperature frigo", register: "temperature", frequency: { type: "giornaliera", moments: ["apertura", "chiusura"] } }];
    const now = d(2, 21, 30);
    const tempLogs = [{ equipmentId: "e1", slot: "ore-10", value: 3, recordedAt: d(2, 10, 5) }];
    const report = buildStatusReport({ controls, equipment: [{ id: "e1", active: true }], tempLogs, now });
    const alarm = buildAlarm(report, "sera");
    expect(alarm.title).toBe("HACCP · oggi ancora da fare: 1 voce");
    expect(alarm.body).toBe("Temperature ore 21.");
    for (const mode of ["mattina", "sera", "stato"]) {
      const a = buildAlarm(report, mode);
      if (a) expect(`${a.title} ${a.body}`).not.toMatch(/ritard|saltat/i);
    }
  });
});

test.describe("Allarmi: script e dispositivi", () => {
  test.describe.configure({ mode: "serial" }); // stessi documenti haccpPushTokens / haccpPushRuns

  const script = async (...args) => {
    const { stdout } = await run("node", ["scripts/push-alarms.js", ...args, "--json"], {
      env: { ...process.env, FIRESTORE_EMULATOR_HOST: "localhost:8080", GCLOUD_PROJECT: "demo-haccp-test", TZ: "Europe/Rome" },
    });
    return JSON.parse(stdout.trim().split("\n").pop());
  };

  test.beforeAll(async () => {
    await clearAsOwner("haccpPushTokens");
    await clearAsOwner("haccpPushRuns");
  });
  test.afterAll(async () => {
    await clearAsOwner("haccpPushTokens");
    await clearAsOwner("haccpPushRuns");
  });

  test("lo script manda solo ai responsabili, toglie i dispositivi non più validi, mattina e sera una volta al giorno", async () => {
    const [adminUid, opUid] = await Promise.all([uidOf(TEST_ADMIN), uidOf(TEST_OPERATOR)]);
    await setPushTokenAsOwner("admin-telefono", { token: "token-admin-1", uid: adminUid, name: "Admin" });
    await setPushTokenAsOwner("admin-vecchio", { token: "invalido-admin-2", uid: adminUid, name: "Admin" });
    await setPushTokenAsOwner("operatore", { token: "token-op", uid: opUid, name: "Operatore" });

    // Prova a secco: cosa manderebbe e a chi, senza scrivere nulla.
    const dry = await script("--mode", "stato", "--dry-run");
    expect(dry.alarm.title).toMatch(/^HACCP · ultimi 7 giorni: /);
    expect(dry.recipients.map((r) => r.id).sort()).toEqual(["admin-telefono", "admin-vecchio"]);
    expect(dry.sent).toBe(0);
    expect(await listAsOwner("haccpPushRuns")).toHaveLength(0);

    // Invio (simulato nell'emulatore): l'operatore no; il token scaduto si toglie.
    const sent = await script("--mode", "prova");
    expect(sent).toMatchObject({ mode: "prova", sent: 1, failed: 1, removed: 1 });
    expect(await ownerDocExists("haccpPushTokens/admin-vecchio")).toBe(false);
    expect(await ownerDocExists("haccpPushTokens/admin-telefono")).toBe(true);
    expect(await ownerDocExists("haccpPushTokens/operatore")).toBe(true);
    const runs = await listAsOwner("haccpPushRuns");
    expect(runs.map((r) => r.title)).toContain("HACCP · notifica di prova");

    // Anche agli operatori, se richiesto.
    const all = await script("--mode", "prova", "--roles", "admin,operatore", "--dry-run");
    expect(all.recipients.map((r) => r.id).sort()).toEqual(["admin-telefono", "operatore"]);

    // Sera: se c'è qualcosa da fare parte una volta sola, poi "già inviato" (salvo --force).
    const first = await script("--mode", "sera");
    if (first.skipped === null) {
      expect(first.alarm.title).toMatch(/^HACCP · oggi ancora da fare: \d+ voc[ei]$/);
      expect((await script("--mode", "sera")).skipped).toBe("già inviato oggi");
      expect((await script("--mode", "sera", "--force")).sent).toBe(1);
    } else {
      expect(first.skipped).toBe("niente da segnalare");
    }

    // Automatico fuori orario: niente.
    const auto = await script("--mode", "auto");
    if (auto.mode === null) expect(auto.skipped).toMatch(/^nessun allarme alle /);
  });

  test("Impostazioni → Notifiche: il responsabile attiva il dispositivo, prova, riceve un allarme e disattiva", async ({ browser }) => {
    await clearAsOwner("haccpPushTokens");
    const context = await browser.newContext({ permissions: ["notifications"] });
    const page = await context.newPage();
    await page.goto("/?sezione=impostazioni");
    await staffLogin(page, TEST_ADMIN);
    const section = page.getByRole("region", { name: "Notifiche" });
    await expect(section).toContainText("alle 10 cosa è rimasto da fare ieri, alle 21 cosa resta da fare oggi", { timeout: 15_000 });
    await expect(section.getByTestId("push-state")).toHaveText("Non attive su questo dispositivo.");

    await section.getByRole("button", { name: "Attiva su questo dispositivo" }).click();
    await expect(section.getByTestId("push-state")).toHaveText("Attive su questo dispositivo.", { timeout: 15_000 });
    await expect(section.getByRole("status")).toHaveText("Attivate: gli allarmi arriveranno su questo dispositivo.");
    const devices = section.getByRole("list", { name: "Dispositivi che ricevono gli allarmi" });
    await expect(devices.getByRole("listitem").filter({ hasText: "(questo)" })).toHaveCount(1);
    const adminUid = await uidOf(TEST_ADMIN);
    await expect.poll(async () => (await listAsOwner("haccpPushTokens")).filter((t) => t.uid === adminUid && t.token.startsWith("emulatore-")).length).toBe(1);

    // Prova locale: la notifica la mostra il service worker.
    const shown = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => `${n.title}|${n.body}`));
    await section.getByRole("button", { name: "Prova su questo dispositivo" }).click();
    await expect.poll(shown).toContain("HACCP · notifica di prova|Così arrivano gli allarmi dei registri su questo dispositivo.");

    // Un allarme come lo manda FCM (solo dati) arriva al service worker e diventa una notifica.
    const cdp = await context.newCDPSession(page);
    const registrations = [];
    cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => registrations.push(...e.registrations));
    await cdp.send("ServiceWorker.enable");
    await expect.poll(() => registrations.length).toBeGreaterThan(0);
    const origin = new URL(page.url()).origin;
    const reg = registrations.find((r) => r.scopeURL.startsWith(origin) && !r.isDeleted);
    await cdp.send("ServiceWorker.deliverPushMessage", {
      origin, registrationId: reg.registrationId,
      data: JSON.stringify({ data: { title: "HACCP · ieri da fare: 2 voci", body: "Temperature ore 21, Pulizia cappa.", tag: "haccp-mattina", url: "/" } }),
    });
    await expect.poll(shown).toContain("HACCP · ieri da fare: 2 voci|Temperature ore 21, Pulizia cappa.");

    await section.getByRole("button", { name: "Disattiva su questo dispositivo" }).click();
    await expect(section.getByTestId("push-state")).toHaveText("Non attive su questo dispositivo.");
    await expect.poll(async () => (await listAsOwner("haccpPushTokens")).filter((t) => t.uid === adminUid).length).toBe(0);
    await context.close();
  });

  test("gli operatori non vedono la sezione Notifiche", async ({ page }) => {
    await page.goto("/?sezione=impostazioni");
    await staffLogin(page, TEST_OPERATOR);
    await expect(page.getByRole("region", { name: "Aspetto" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("region", { name: "Notifiche" })).toHaveCount(0);
  });
});

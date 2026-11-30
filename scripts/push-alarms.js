#!/usr/bin/env node
// Allarmi push dei registri HACCP ai responsabili.
//
//   node scripts/push-alarms.js [--mode auto|mattina|sera|stato|prova]
//                               [--dry-run] [--force] [--roles admin,operatore] [--json]
//
// Legge i registri (stesso calcolo della Home e dello scontrino:
// src/core/statusReport.js), prepara il messaggio (src/core/pushAlarms.js)
// e lo manda con Firebase Cloud Messaging a tutti i dispositivi attivati in
// Impostazioni → Notifiche dagli account con quei ruoli (di base: admin).
//
//  - --mode auto (di base): l'allarme dell'ora di Roma (10 → mattina,
//    21 → sera), altrimenti niente. Lo usa il workflow programmato
//    (.github/workflows/push-alarms.yml), che parte due volte per l'ora
//    solare/legale: va lanciato con TZ=Europe/Rome.
//  - mattina/sera partono una volta al giorno (haccpPushRuns/{modo-giorno}),
//    salvo --force; stato e prova ogni volta.
//  - --dry-run: stampa cosa manderebbe e a chi, senza mandare né scrivere.
//  - I dispositivi che FCM dà per non più validi si tolgono da soli.
//
// Credenziali: GOOGLE_APPLICATION_CREDENTIALS (account di servizio con
// lettura/scrittura Firestore e invio FCM). Con FIRESTORE_EMULATOR_HOST
// gira contro l'emulatore; lì l'invio è sempre simulato (PUSH_FAKE_SEND).
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore, Timestamp, FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { effectiveControls } from "../src/core/schedule.js";
import { allRegisters } from "../src/core/registers.js";
import { reportWindowStart, buildStatusReport } from "../src/core/statusReport.js";
import { buildAlarm, dueMode, romeDayKey, ALARM_MODES } from "../src/core/pushAlarms.js";

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};

const EMULATOR = !!process.env.FIRESTORE_EMULATOR_HOST;
const FAKE_SEND = EMULATOR || process.env.PUSH_FAKE_SEND === "1";
const projectId = process.env.HACCP_PROJECT_ID || process.env.GCLOUD_PROJECT || "menu-masseria-della-pian";
const APP_URL = process.env.HACCP_APP_URL || "https://haccp.masseria-della-piana.it/";

const out = { mode: null, sent: 0, failed: 0, removed: 0, recipients: [], alarm: null, skipped: null };
const say = (...m) => { if (!flag("json")) console.log(...m); };
const finish = (code = 0) => {
  if (flag("json")) console.log(JSON.stringify(out));
  process.exit(code);
};

async function loadReport(db, now) {
  const since = Timestamp.fromDate(reportWindowStart(now));
  const all = async (name) => (await db.collection(name).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const recent = async (name) => (await db.collection(name).where("recordedAt", ">=", since).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const [planSnap, modulesSnap, equipment, cleaningTasks, tempLogs, cleaningLogs, entries, ncSnap] = await Promise.all([
    db.doc("settings/plan").get(),
    db.doc("settings/modules").get(),
    all("equipment"),
    all("cleaningTasks"),
    recent("temperatureLogs"),
    recent("cleaningLogs"),
    recent("registerEntries"),
    db.collection("registerEntries").where("registerType", "==", "nonconformita").where("values.status", "==", "aperta").get(),
  ]);
  const planDoc = planSnap.exists ? planSnap.data() : null;
  const modules = modulesSnap.exists ? modulesSnap.data() : {};
  const customLabels = Object.fromEntries(allRegisters(planDoc?.plan?.customRegisters || []).map((r) => [r.id, r.label]));
  const { controls } = effectiveControls(planDoc, cleaningTasks);
  const enabled = controls.filter((c) => ["temperature", "pulizie"].includes(c.register) || modules[c.register] !== false);
  const openNc = ncSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return buildStatusReport({ controls: enabled, equipment, tempLogs, cleaningLogs, entries, openNc, customLabels, now });
}

// Dispositivi dei responsabili: haccpPushTokens con il ruolo attuale
// dell'account (un ex admin non riceve più nulla).
async function recipients(db, roles) {
  const tokens = (await db.collection("haccpPushTokens").get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const uids = [...new Set(tokens.map((t) => t.uid))];
  const staff = Object.fromEntries(await Promise.all(uids.map(async (uid) => [uid, (await db.doc(`haccpStaff/${uid}`).get()).data() || null])));
  return tokens.filter((t) => t.token && roles.includes(staff[t.uid]?.role)).map((t) => ({ ...t, name: staff[t.uid]?.name || t.name || "" }));
}

// Invio simulato (emulatore e test): i token che iniziano con "invalido-"
// risultano non più registrati, come li segnala FCM.
function fakeSend(tokens) {
  return {
    responses: tokens.map((t) => (t.startsWith("invalido-")
      ? { success: false, error: { code: "messaging/registration-token-not-registered", message: "simulato" } }
      : { success: true })),
  };
}

async function main() {
  const now = new Date();
  const requested = option("mode", "auto");
  const mode = requested === "auto" ? dueMode(now) : requested;
  out.mode = mode;
  if (!mode) {
    out.skipped = `nessun allarme alle ${now.getHours()}:${String(now.getMinutes()).padStart(2, "0")}`;
    say(`Nessun allarme previsto adesso (${now.toString()}).`);
    return finish();
  }
  if (!ALARM_MODES.includes(mode)) {
    console.error(`Modo sconosciuto: ${mode}. Usa: auto, ${ALARM_MODES.join(", ")}.`);
    return finish(2);
  }

  initializeApp(EMULATOR ? { projectId } : { credential: applicationDefault(), projectId });
  const db = getFirestore();
  const roles = option("roles", "admin").split(",").map((r) => r.trim()).filter(Boolean);
  const once = mode === "mattina" || mode === "sera";
  const runRef = db.doc(`haccpPushRuns/${mode}-${romeDayKey(now)}`);

  if (once && !flag("force") && !flag("dry-run") && (await runRef.get()).exists) {
    out.skipped = "già inviato oggi";
    say(`Allarme "${mode}" già inviato oggi: niente da fare (--force per rimandarlo).`);
    return finish();
  }

  const report = mode === "prova" ? null : await loadReport(db, now);
  const alarm = mode === "prova" ? buildAlarm({ stalled: [], openNc: [] }, "prova", { appUrl: APP_URL }) : buildAlarm(report, mode, { appUrl: APP_URL });
  out.alarm = alarm;
  if (!alarm) {
    out.skipped = "niente da segnalare";
    say(`Allarme "${mode}": niente da segnalare.`);
    return finish();
  }

  const list = await recipients(db, roles);
  out.recipients = list.map((t) => ({ id: t.id, uid: t.uid, name: t.name, device: t.device || "" }));
  say(`${alarm.title}\n${alarm.body}\n→ ${list.length} dispositivi (${roles.join(", ")})${flag("dry-run") ? " [prova a secco, niente inviato]" : ""}`);
  if (flag("dry-run")) return finish();
  if (list.length === 0) {
    out.skipped = "nessun dispositivo attivato";
    say("Nessun dispositivo attivato: Impostazioni → Notifiche nell'app.");
    return finish();
  }

  // Solo dati (niente "notification" di FCM): la notifica la mostra
  // public/sw.js, uguale su Android, iPhone (app sulla Home) e computer.
  const tokens = list.map((t) => t.token);
  const message = {
    tokens,
    data: { title: alarm.title, body: alarm.body, tag: alarm.tag, url: alarm.url },
    webpush: { headers: { Urgency: "high", TTL: String(6 * 3600) } },
  };
  const res = FAKE_SEND ? fakeSend(tokens) : await getMessaging().sendEachForMulticast(message);

  const gone = [];
  res.responses.forEach((r, i) => {
    if (r.success) { out.sent += 1; return; }
    out.failed += 1;
    const code = r.error?.code || "";
    say(`  ✗ ${list[i].name} (${list[i].device || "dispositivo"}): ${code} ${r.error?.message || ""}`);
    if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token") gone.push(list[i].id);
  });
  await Promise.all(gone.map((id) => db.doc(`haccpPushTokens/${id}`).delete()));
  out.removed = gone.length;

  await db.collection("haccpPushRuns").doc(once ? runRef.id : `${mode}-${now.getTime()}`).set({
    mode, title: alarm.title, body: alarm.body, sent: out.sent, failed: out.failed, removed: out.removed,
    simulated: FAKE_SEND, at: FieldValue.serverTimestamp(),
  });
  say(`Inviato a ${out.sent}, non riuscito a ${out.failed}${gone.length ? ` (${gone.length} dispositivi non più validi tolti)` : ""}.`);
  return finish(out.sent === 0 && out.failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("[allarmi] Errore:", err);
  process.exit(1);
});

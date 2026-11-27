// Firestore helpers for temperature readings.
//
// `source` is "manual" for every reading an operator enters here (Fase 1).
// It's already part of the schema so when the probe/gateway integration
// (Fase 2, see ROADMAP.md) starts writing readings automatically, it writes
// "sensor" into the same collection with the same shape, and nothing
// downstream (reports, out-of-range detection) needs to change or migrate
// old data. A third value, "demo", is written only by demoData.js in a demo
// environment (DEMO_TOOLS, env.js): never shown anywhere, used only to
// remove generated readings in bulk.
//
// Out-of-range readings are never rejected. The check view only requires a
// `correctiveNote` before it lets the operator close the form (soft block,
// see TemperatureCheck.jsx) — the value itself is always saved, because the
// register's whole purpose is to catch equipment problems, and a hidden
// reading is a hidden problem.
import {
  collection, doc, setDoc, onSnapshot, query, where, orderBy, limit, serverTimestamp, Timestamp, getDocs,
} from "firebase/firestore";
import { db } from "./firebase-db";
import { trackWrite } from "./syncStatus";

export const TEMPERATURE_LOGS_COLLECTION = "temperatureLogs";

export const TIME_SLOTS = [
  { id: "apertura", label: "Apertura" },
  { id: "meta-giornata", label: "Metà giornata" },
  { id: "chiusura", label: "Chiusura" },
];

export function temperatureLogsRef() {
  return collection(db, TEMPERATURE_LOGS_COLLECTION);
}

// All of today's readings (every piece of equipment), newest first — one
// listener for the whole check view, which then groups them by
// equipmentId/slot client-side. A day's worth of readings across a
// restaurant's fridges is a handful of documents, so a single subscription
// is both simpler and cheaper than one listener per equipment card.
export function subscribeTodayLogs(dayStart, onChange, onError) {
  const q = query(
    temperatureLogsRef(),
    where("recordedAt", ">=", Timestamp.fromDate(dayStart)),
    orderBy("recordedAt", "desc")
  );
  // includeMetadataChanges: a reading saved offline shows up at once
  // (`pending: true`, estimated time), then flips to synced when the server
  // confirms it.
  return onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
    onChange(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }), pending: d.metadata.hasPendingWrites })));
  }, onError);
}

// Readings in an arbitrary date range, optionally narrowed to one zone
// and/or one piece of equipment — feeds the flexible PDF export
// (Report.jsx). No upper bound on the range on purpose: an ASL inspection
// can ask for any period. equipmentId narrows further than zoneId when both
// are given (an equipment always belongs to exactly one zone).
export async function fetchLogsInRange({ from, to, zoneId, equipmentId }) {
  const clauses = [
    where("recordedAt", ">=", Timestamp.fromDate(from)),
    where("recordedAt", "<=", Timestamp.fromDate(to)),
  ];
  if (equipmentId) clauses.push(where("equipmentId", "==", equipmentId));
  else if (zoneId) clauses.push(where("zoneId", "==", zoneId));
  const q = query(temperatureLogsRef(), ...clauses, orderBy("recordedAt", "asc"), limit(5000));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Id generated locally and the write is NOT awaited by the caller: with the
// offline cache the promise only settles when the server confirms, which in
// a kitchen without wifi may take hours. The reading is already in the local
// cache (and on screen); trackWrite counts it for the sync banner.
export function recordTemperatureLog({
  equipmentId, zoneId, value, slot, outOfRange, correctiveNote, userId, userName,
}) {
  return trackWrite(setDoc(doc(temperatureLogsRef()), {
    equipmentId,
    zoneId,
    value,
    slot,
    source: "manual",
    outOfRange,
    correctiveNote: outOfRange ? correctiveNote.trim() : null,
    userId,
    userName,
    recordedAt: Timestamp.fromDate(new Date()),
    createdAt: serverTimestamp(),
  }));
}

export function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfDay(date) {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

// Firestore helpers for cleaning task completions — a plain, neutral record
// of what was done and when. On purpose there is no concept of a "missed"
// or "overdue" task anywhere in this module: the plan is meant to help
// operators log quickly, not to police them (see CleaningPlan.jsx). Absence
// of a log is just absence of a log, never flagged.
//
// A completion recorded here normally has no `source` field at all. The
// one exception is demoData.js (demo environments only, see env.js), which
// writes `source: "demo"` so generated completions can be removed in bulk;
// the field is never shown.
import {
  collection, doc, setDoc, onSnapshot, query, where, orderBy, limit, serverTimestamp, Timestamp, getDocs,
} from "firebase/firestore";
import { db } from "../../firebase/firebase-db";
import { trackWrite } from "../../app/syncStatus";
import { buildCleaningLog } from "../../core/records.js";

export const CLEANING_LOGS_COLLECTION = "cleaningLogs";

export function cleaningLogsRef() {
  return collection(db, CLEANING_LOGS_COLLECTION);
}

// Today's completions, used to show a plain checkmark next to each task
// already logged today — read-only feedback, not a countdown.
export function subscribeTodayCleaningLogs(dayStart, onChange, onError) {
  const q = query(
    cleaningLogsRef(),
    where("recordedAt", ">=", Timestamp.fromDate(dayStart)),
    orderBy("recordedAt", "desc")
  );
  return onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
    onChange(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }), pending: d.metadata.hasPendingWrites })));
  }, onError);
}

// Optionally narrowed to one zone — feeds the flexible PDF export
// (Report.jsx), same shape as temperatureLogs.js's fetchLogsInRange.
export async function fetchCleaningLogsInRange({ from, to, zoneId }) {
  const clauses = [
    where("recordedAt", ">=", Timestamp.fromDate(from)),
    where("recordedAt", "<=", Timestamp.fromDate(to)),
  ];
  if (zoneId) clauses.push(where("zoneId", "==", zoneId));
  const q = query(cleaningLogsRef(), ...clauses, orderBy("recordedAt", "asc"), limit(5000));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// `taskName`/`zoneId` are a snapshot taken at completion time, not a live
// reference: if a task definition is later renamed or archived, past
// completions keep reading correctly instead of showing "(untitled)".
// Not awaited by the caller (works offline, see recordTemperatureLog).
export function recordCleaningCompletion(args) {
  return trackWrite(setDoc(doc(cleaningLogsRef()), {
    ...buildCleaningLog(args), recordedAt: Timestamp.fromDate(new Date()),
    createdAt: serverTimestamp(),
  }));
}

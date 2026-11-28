// Firestore helpers for the cleaning plan's task definitions (what to do,
// how often, with what product/DPI) — see cleaningLogs.js for the record of
// what was actually done.
import {
  collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, serverTimestamp,
} from "firebase/firestore";
import { db } from "../../firebase/firebase-db";

export const CLEANING_TASKS_COLLECTION = "cleaningTasks";

export const FREQUENCIES = [
  { id: "giornaliera", label: "Giornaliera" },
  { id: "settimanale", label: "Settimanale" },
  { id: "mensile", label: "Mensile" },
];

export function cleaningTasksRef() {
  return collection(db, CLEANING_TASKS_COLLECTION);
}

export function cleaningTaskRef(taskId) {
  return doc(db, CLEANING_TASKS_COLLECTION, taskId);
}

export function subscribeCleaningTasks(onChange, onError) {
  const q = query(cleaningTasksRef(), orderBy("name", "asc"));
  return onSnapshot(q, (snap) => {
    onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  }, onError);
}

export function activeCleaningTasks(tasks) {
  return tasks.filter((t) => t.active !== false);
}

export async function createCleaningTask({ name, zoneId, frequency, product, dwellTime, ppe }) {
  return addDoc(cleaningTasksRef(), {
    name: name.trim(),
    zoneId,
    frequency,
    product: product?.trim() || "",
    dwellTime: dwellTime?.trim() || "",
    ppe: ppe?.trim() || "",
    active: true,
    createdAt: serverTimestamp(),
  });
}

export async function updateCleaningTask(taskId, patch) {
  return updateDoc(cleaningTaskRef(taskId), patch);
}

export async function setCleaningTaskActive(taskId, active) {
  return updateDoc(cleaningTaskRef(taskId), { active });
}

export async function deleteCleaningTask(taskId) {
  return deleteDoc(cleaningTaskRef(taskId));
}

// Firestore helpers for zones (Cucina, Bar, Pizzeria, Magazzino, ...).
// Configurable by the admin: no fixed enum, every restaurant lays out its
// kitchen differently. Referenced by id from equipment.js and
// cleaningTasks.js, never duplicated by name.
import {
  collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, serverTimestamp,
} from "firebase/firestore";
import { db } from "../../firebase/firebase-db";

export const ZONES_COLLECTION = "zones";

export function zonesRef() {
  return collection(db, ZONES_COLLECTION);
}

export function zoneRef(zoneId) {
  return doc(db, ZONES_COLLECTION, zoneId);
}

export function subscribeZones(onChange, onError) {
  const q = query(zonesRef(), orderBy("order", "asc"));
  return onSnapshot(q, (snap) => {
    onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  }, onError);
}

// `order` places new zones at the end of the list shown in every picker
// (equipment form, cleaning task form, temperature check) without the admin
// having to renumber anything by hand.
export async function createZone({ name, order }) {
  return addDoc(zonesRef(), { name: name.trim(), order, createdAt: serverTimestamp() });
}

export async function renameZone(zoneId, name) {
  return updateDoc(zoneRef(zoneId), { name: name.trim() });
}

export async function reorderZone(zoneId, order) {
  return updateDoc(zoneRef(zoneId), { order });
}

export async function deleteZone(zoneId) {
  return deleteDoc(zoneRef(zoneId));
}

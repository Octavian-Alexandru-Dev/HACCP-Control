// Firestore helpers for the equipment registry (fridges/freezers/cold
// rooms). Each item carries its own tolerance range (tMin/tMax): the
// temperature check view (temperatureLogs.js) flags a reading as out of
// range by comparing it against this range, not a global constant.
import {
  collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, serverTimestamp,
} from "firebase/firestore";
import { db } from "./firebase-db";

export const EQUIPMENT_COLLECTION = "equipment";

export function equipmentRef() {
  return collection(db, EQUIPMENT_COLLECTION);
}

export function equipmentDocRef(equipmentId) {
  return doc(db, EQUIPMENT_COLLECTION, equipmentId);
}

// Includes inactive equipment (decommissioned but kept for historical
// reports): callers that only care about what's currently in use filter on
// `active` client-side (see activeEquipment below) rather than needing a
// second, narrower subscription.
export function subscribeEquipment(onChange, onError) {
  const q = query(equipmentRef(), orderBy("name", "asc"));
  return onSnapshot(q, (snap) => {
    onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  }, onError);
}

export function activeEquipment(equipmentList) {
  return equipmentList.filter((e) => e.active !== false);
}

export function equipmentByZone(equipmentList, zoneId) {
  return equipmentList.filter((e) => e.zoneId === zoneId);
}

export async function createEquipment({ name, zoneId, tMin, tMax }) {
  return addDoc(equipmentRef(), {
    name: name.trim(), zoneId, tMin, tMax, active: true, createdAt: serverTimestamp(),
  });
}

export async function updateEquipment(equipmentId, patch) {
  return updateDoc(equipmentDocRef(equipmentId), patch);
}

export async function setEquipmentActive(equipmentId, active) {
  return updateDoc(equipmentDocRef(equipmentId), { active });
}

export async function deleteEquipment(equipmentId) {
  return deleteDoc(equipmentDocRef(equipmentId));
}

export function isOutOfRange(value, equipment) {
  return value < equipment.tMin || value > equipment.tMax;
}

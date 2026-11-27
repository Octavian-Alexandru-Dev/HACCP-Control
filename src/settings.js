// Moduli attivi del locale (settings/modules): l'admin sceglie quali
// registri compaiono nella dashboard. Permette di proporre l'app in due
// piani (Base / Pro, vedi PLANS in registers.js) o di nascondere registri
// che un locale non usa (es. niente friggitrice → niente registro olio),
// senza toccare il codice. Un modulo mai configurato è attivo.
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "./firebase-db";

export function modulesDocRef() {
  return doc(db, "settings", "modules");
}

export function subscribeModules(onChange, onError) {
  return onSnapshot(modulesDocRef(), (snap) => onChange(snap.exists() ? snap.data() : {}), onError);
}

export function isModuleEnabled(modules, id) {
  return modules?.[id] !== false;
}

export async function setModuleEnabled(id, enabled) {
  return setDoc(modulesDocRef(), { [id]: enabled }, { merge: true });
}

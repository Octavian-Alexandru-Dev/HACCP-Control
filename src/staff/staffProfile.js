// Firestore helpers for the authenticated user's own haccpStaff/{uid} document —
// role (read elsewhere via staff-shared.jsx's useStaffSession) plus the
// digital signature stamped on PDF reports (Report.jsx).
import { doc, updateDoc, getDoc } from "firebase/firestore";
import { db } from "../firebase/firebase-db";
import { applyAppearance } from "../ui/appearance";
import { normalizeAppearance } from "../ui/themes";

export function staffDocRef(uid) {
  return doc(db, "haccpStaff", uid);
}

export async function updateOwnSignature(uid, signatureUrl) {
  return updateDoc(staffDocRef(uid), { signatureUrl });
}

// Looks up the signature image for each operator who appears in a report
// (Report.jsx), keyed by uid. Each entry's own signature is stamped on
// their own entries only — never one operator's signature on another's
// record, and never on an entry nobody actually created (see
// PrintReport.jsx).
export async function fetchSignatures(userIds) {
  const uniqueIds = [...new Set(userIds)];
  const entries = await Promise.all(uniqueIds.map(async (uid) => {
    const snap = await getDoc(staffDocRef(uid));
    return [uid, snap.exists() ? (snap.data().signatureUrl || null) : null];
  }));
  return Object.fromEntries(entries);
}

// Preferenze personali della navigazione (ordine e voci nascoste, vedi
// Navigation.jsx): ognuno sistema la propria barra laterale senza toccare
// quella degli altri. `null` = torna all'ordine predefinito.
export async function updateNavPrefs(uid, navPrefs) {
  return updateDoc(staffDocRef(uid), { navPrefs });
}

// Aspetto personale (tema + chiaro/scuro, vedi themes.js): si applica
// subito su questo dispositivo (ottimistico) e si salva sull'utente.
export async function saveAppearance(uid, value) {
  const next = normalizeAppearance(value);
  applyAppearance(next);
  return updateDoc(staffDocRef(uid), { appearance: next });
}

// Modalità demo (solo ambiente di demo, Impostazioni): sblocca modifica e
// cancellazione di qualsiasi voce. Le regole la rispettano solo nel progetto
// di demo (documento demo/progetto): in produzione non sblocca nulla.
export function saveDemoMode(uid, enabled) {
  return updateDoc(staffDocRef(uid), { demoMode: !!enabled });
}

// Firestore helpers per le voci dei registri "a modulo" (vedi registers.js):
// una sola collection `registerEntries`, ogni voce porta `registerType`.
// Una collection unica (invece di una per registro) tiene semplici regole,
// indici, backup e report: aggiungere un registro non richiede nuove rule.
//
// Come per il registro temperature, una voce non conforme non viene mai
// rifiutata: porta `nonConforming: true`, l'elenco dei motivi e l'azione
// correttiva obbligatoria (blocco soft nel modulo, RegisterView.jsx).
import {
  collection, doc, setDoc, updateDoc, onSnapshot, query, where, orderBy, limit, serverTimestamp, Timestamp, getDocs,
} from "firebase/firestore";
import { db } from "./firebase-db";

export const REGISTER_ENTRIES_COLLECTION = "registerEntries";

export function registerEntriesRef() {
  return collection(db, REGISTER_ENTRIES_COLLECTION);
}

// Ultime voci di un registro (storico a schermo): le più recenti per prime.
export function subscribeRecentEntries(registerType, onChange, onError, max = 50) {
  const q = query(
    registerEntriesRef(),
    where("registerType", "==", registerType),
    orderBy("createdAt", "desc"),
    limit(max)
  );
  return onSnapshot(q, (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
}

// Voci di tutti i registri da una data in poi: alimenta gli avvisi della
// dashboard (non conformità aperte, anomalie recenti).
export function subscribeEntriesSince(since, onChange, onError) {
  const q = query(registerEntriesRef(), where("createdAt", ">=", Timestamp.fromDate(since)), orderBy("createdAt", "desc"));
  return onSnapshot(q, (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
}

// Non conformità ancora aperte, a prescindere dalla data.
export function subscribeOpenNonConformities(onChange, onError) {
  const q = query(registerEntriesRef(), where("registerType", "==", "nonconformita"), where("values.status", "==", "aperta"));
  return onSnapshot(q, (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
}

export async function fetchEntriesInRange({ from, to, registerTypes }) {
  const q = query(
    registerEntriesRef(),
    where("createdAt", ">=", Timestamp.fromDate(from)),
    where("createdAt", "<=", Timestamp.fromDate(to)),
    orderBy("createdAt", "asc"),
    limit(10000)
  );
  const snap = await getDocs(q);
  const all = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return registerTypes ? all.filter((e) => registerTypes.includes(e.registerType)) : all;
}

// L'id del documento si genera in locale e la scrittura NON si attende
// prima di restituirlo: con la cache offline di Firestore la promessa si
// risolve solo quando il server conferma, cosa che in una cucina senza
// rete può non succedere per ore. Il chiamante svuota subito il modulo e
// usa `saved` solo per segnalare un eventuale errore.
// `controlId`: il controllo del piano HACCP da cui è partita la
// registrazione (schedule.js lo usa per segnarlo "Fatto").
export function recordRegisterEntry({ registerType, values, reasons, correctiveNote, userId, userName, lotId = null, controlId = null }) {
  const nonConforming = reasons.length > 0;
  const ref = doc(registerEntriesRef());
  const saved = setDoc(ref, {
    registerType,
    values,
    nonConforming,
    reasons,
    correctiveNote: nonConforming ? correctiveNote.trim() : null,
    lotId,
    controlId,
    source: "manual",
    userId,
    userName,
    createdAt: serverTimestamp(),
  });
  return { id: ref.id, saved };
}

// Unica modifica ammessa su una voce già registrata: chiudere una non
// conformità (stato aperta → chiusa), con chi e quando. Il resto della voce
// resta com'è stato scritto: un registro di autocontrollo non si riscrive.
export async function closeNonConformity(entryId, { userName }) {
  return updateDoc(doc(db, REGISTER_ENTRIES_COLLECTION, entryId), {
    "values.status": "chiusa",
    closedBy: userName,
    closedAt: serverTimestamp(),
  });
}

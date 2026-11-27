// Magazzino lotti: il cuore di tracciabilità, rintracciabilità e scadenze.
//
// Un lotto nasce in due modi:
//  - "ingresso": merce accettata nel registro Accettazione merce
//    (fornitore, lotto del fornitore, scadenza);
//  - "produzione": un semilavorato/prodotto finito preparato in cucina da
//    una ricetta (productions.js), con i lotti degli ingredienti usati.
//
// Da qui si risale in entrambe le direzioni: da un lotto di prodotto finito
// agli ingredienti e ai fornitori (rintracciabilità a monte) e da un lotto
// in ingresso a tutte le produzioni che lo hanno usato (a valle) — quello
// che serve davvero in caso di richiamo di un prodotto.
//
// `status`: "disponibile" finché c'è in magazzino, poi "esaurito" (usato
// tutto) o "smaltito" (eliminato, es. scaduto). Un lotto non si cancella
// mai: deve restare consultabile per la tracciabilità.
import {
  collection, doc, setDoc, updateDoc, onSnapshot, query, orderBy, serverTimestamp, Timestamp,
} from "firebase/firestore";
import { db } from "./firebase-db";
import { trackWrite } from "./syncStatus";

export const LOTS_COLLECTION = "lots";

export const LOT_STATUSES = [
  { id: "disponibile", label: "Disponibile" },
  { id: "esaurito", label: "Esaurito" },
  { id: "smaltito", label: "Smaltito" },
];

export function subscribeLots(onChange, onError) {
  const q = query(collection(db, LOTS_COLLECTION), orderBy("recordedAt", "desc"));
  return onSnapshot(q, (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }))), onError);
}

// Come recordRegisterEntry: id generato in locale, scrittura non attesa
// (funziona anche offline), `saved` per intercettare un errore.
export function createLot(lot) {
  const ref = doc(collection(db, LOTS_COLLECTION));
  const saved = trackWrite(setDoc(ref, {
    status: "disponibile",
    ingredientLotIds: [],
    ...lot,
    recordedAt: Timestamp.fromDate(new Date()),
    createdAt: serverTimestamp(),
  }));
  return { id: ref.id, saved };
}

export async function setLotStatus(lotId, status, { userName }) {
  return updateDoc(doc(db, LOTS_COLLECTION, lotId), { status, statusBy: userName, statusAt: serverTimestamp() });
}

// Codice lotto interno per le produzioni: P-AAAAMMGG-XXXX. Leggibile a
// colpo d'occhio sull'etichetta (data di produzione) e abbastanza casuale
// da non collidere tra due produzioni dello stesso giorno.
export function newProductionLotCode(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `P-${y}${m}${d}-${rnd}`;
}

// Giorni mancanti alla scadenza (negativo = scaduto), a mezzanotte locale.
export function daysToExpiry(expiry, today = new Date()) {
  if (!expiry) return null;
  const [y, m, d] = String(expiry).split("-").map(Number);
  const exp = new Date(y, m - 1, d);
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((exp - t) / 86400000);
}

export const EXPIRY_WARNING_DAYS = 3;

// `warningDays`: preavviso, dal piano HACCP (limits.expiryWarningDays) se c'è.
export function expiryState(lot, today = new Date(), warningDays = EXPIRY_WARNING_DAYS) {
  if (lot.status !== "disponibile") return "chiuso";
  const days = daysToExpiry(lot.expiry, today);
  if (days === null) return "nd";
  if (days < 0) return "scaduto";
  if (days <= warningDays) return "in-scadenza";
  return "ok";
}

export function isoDateAfterDays(days, from = new Date()) {
  const d = new Date(from);
  d.setDate(d.getDate() + Number(days || 0));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

// Ricerca libera per codice lotto, prodotto o fornitore (case/accent
// insensitive): la tracciabilità deve rispondere in un secondo anche con
// centinaia di lotti, quindi il filtro è client-side sulla lista già in
// memoria, senza query aggiuntive.
export function normalize(text) {
  return String(text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

export function searchLots(lots, q, { suppliers = [] } = {}) {
  const needle = normalize(q);
  if (!needle) return lots;
  const supplierName = (id) => suppliers.find((s) => s.id === id)?.name || "";
  return lots.filter((l) =>
    normalize(l.code).includes(needle) ||
    normalize(l.product).includes(needle) ||
    normalize(supplierName(l.supplierId)).includes(needle)
  );
}

// Rintracciabilità a valle: lotti di produzione che hanno usato `lotId`.
export function lotsUsing(lots, lotId) {
  return lots.filter((l) => (l.ingredientLotIds || []).includes(lotId));
}

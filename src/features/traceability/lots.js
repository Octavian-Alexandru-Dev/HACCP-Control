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
import { db } from "../../firebase/firebase-db";
import { trackWrite } from "../../app/syncStatus";
import { buildLot } from "../../core/records.js";

export const LOTS_COLLECTION = "lots";

export { LOT_STATUSES } from "../../core/lotLogic.js";

export function subscribeLots(onChange, onError) {
  const q = query(collection(db, LOTS_COLLECTION), orderBy("recordedAt", "desc"));
  return onSnapshot(q, (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }))), onError);
}

// Come recordRegisterEntry: id generato in locale, scrittura non attesa
// (funziona anche offline), `saved` per intercettare un errore.
// `id` facoltativo: chi deve citare il lotto in un'altra voce (produzione)
// lo genera prima con newLotId().
export function newLotId() {
  return doc(collection(db, LOTS_COLLECTION)).id;
}

export function createLot(lot, id = null) {
  const ref = id ? doc(db, LOTS_COLLECTION, id) : doc(collection(db, LOTS_COLLECTION));
  const saved = trackWrite(setDoc(ref, {
    ...buildLot(lot),
    recordedAt: Timestamp.fromDate(new Date()),
    createdAt: serverTimestamp(),
  }));
  return { id: ref.id, saved };
}

export async function setLotStatus(lotId, status, { userName }) {
  return updateDoc(doc(db, LOTS_COLLECTION, lotId), { status, statusBy: userName, statusAt: serverTimestamp() });
}

// Logica pura (codici, scadenze, ricerca, FEFO): in core/lotLogic.js,
// condivisa con il bot.
export {
  newProductionLotCode, daysToExpiry, EXPIRY_WARNING_DAYS, expiryState, isoDateAfterDays,
  normalize, searchLots, lotsUsing, candidateLots,
} from "../../core/lotLogic.js";

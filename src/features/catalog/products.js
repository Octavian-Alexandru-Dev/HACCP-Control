// Articoli di magazzino: l'anagrafica di ciò che entra in cucina (farina,
// pecorino, passata…), con unità di misura, allergeni, fornitore abituale e
// prezzo d'acquisto per unità.
//
// Predisposizione del modulo Magazzino (docs/brainstorming-magazzino-
// assistente.md, fase M1): oggi gli articoli servono a
//  - scegliere gli ingredienti delle ricette dal magazzino invece di
//    scriverli a mano (allergeni e food cost calcolati da qui);
//  - collegare i lotti in ingresso (Accettazione merce) e quelli usati
//    nelle produzioni allo stesso articolo, per una tracciabilità che non
//    dipende da come qualcuno ha scritto il nome.
// Giacenze, movimenti e inventario arriveranno con il magazzino vero e
// proprio, sopra questa stessa anagrafica.
import {
  collection, doc, setDoc, updateDoc, onSnapshot, query, orderBy, serverTimestamp, Timestamp, getDoc,
} from "firebase/firestore";
import { db } from "../../firebase/firebase-db";
import { trackWrite } from "../../app/syncStatus";

export const PRODUCTS_COLLECTION = "products";

// Logica pura (unità, conversioni, abbinamento per nome, euro): in
// core/inventory.js, condivisa con il bot.
export { UNITS, convertQty, PRODUCT_CATEGORIES, findProductByName, formatEuro } from "../../core/inventory.js";

export function subscribeProducts(onChange, onError) {
  const q = query(collection(db, PRODUCTS_COLLECTION), orderBy("name", "asc"));
  return onSnapshot(q, (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
}

export function createProduct({ name, category, baseUnit, allergens, supplierId, unitCost }) {
  const ref = doc(collection(db, PRODUCTS_COLLECTION));
  const saved = trackWrite(setDoc(ref, {
    name: name.trim(), category: category || "Altro", baseUnit: baseUnit || "kg", allergens: allergens || [],
    supplierId: supplierId || "", unitCost: unitCost === "" || unitCost == null ? null : Number(unitCost),
    active: true, recordedAt: Timestamp.fromDate(new Date()), createdAt: serverTimestamp(),
  }));
  return { id: ref.id, saved };
}

export function updateProduct(id, patch) {
  return trackWrite(updateDoc(doc(db, PRODUCTS_COLLECTION, id), patch));
}

export async function getProduct(id) {
  const snap = await getDoc(doc(db, PRODUCTS_COLLECTION, id));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

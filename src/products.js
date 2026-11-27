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
import { db } from "./firebase-db";
import { trackWrite } from "./syncStatus";
import { normalize } from "./lots";

export const PRODUCTS_COLLECTION = "products";

// Unità base: le quantità delle ricette e (in futuro) le giacenze si
// esprimono in queste; il prezzo è "per unità base".
export const UNITS = [
  { id: "kg", label: "kg" },
  { id: "g", label: "g" },
  { id: "l", label: "l" },
  { id: "ml", label: "ml" },
  { id: "pz", label: "pz" },
];

// Conversione tra unità compatibili (g↔kg, ml↔l); null se incompatibili.
const TO_BASE = { g: ["kg", 0.001], kg: ["kg", 1], ml: ["l", 0.001], l: ["l", 1], pz: ["pz", 1] };
export function convertQty(qty, from, to) {
  if (qty == null || !from || !to) return null;
  const [fb, ff] = TO_BASE[from] || [];
  const [tb, tf] = TO_BASE[to] || [];
  if (!fb || fb !== tb) return null;
  return (qty * ff) / tf;
}

export const PRODUCT_CATEGORIES = [
  "Carni", "Pesce", "Latticini e formaggi", "Uova", "Ortofrutta", "Farine e pasta", "Conserve e salse",
  "Oli e grassi", "Spezie e aromi", "Bevande", "Altro",
];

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

// Abbina un nome scritto a mano a un articolo (stesso nome, senza
// maiuscole/accenti): serve nel periodo transitorio per collegare
// ingredienti e lotti inseriti come testo libero.
export function findProductByName(products, name) {
  const n = normalize(name);
  return products.find((p) => normalize(p.name) === n) || null;
}

export function formatEuro(n) {
  if (n == null || Number.isNaN(n)) return "—";
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(n);
}

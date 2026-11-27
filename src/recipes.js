// Ricette (schede di produzione): ingredienti, allergeni, durata del
// prodotto finito e modalità di conservazione. Usate dalle Produzioni per
// proporre i lotti degli ingredienti in magazzino e per stampare
// l'etichetta del lotto prodotto.
import {
  collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, serverTimestamp,
} from "firebase/firestore";
import { db } from "./firebase-db";

export const RECIPES_COLLECTION = "recipes";

// I 14 allergeni dell'Allegato II del Reg. UE 1169/2011, obbligatori in
// etichetta e da evidenziare nell'elenco ingredienti.
export const ALLERGENS = [
  { id: "glutine", label: "Cereali con glutine" },
  { id: "crostacei", label: "Crostacei" },
  { id: "uova", label: "Uova" },
  { id: "pesce", label: "Pesce" },
  { id: "arachidi", label: "Arachidi" },
  { id: "soia", label: "Soia" },
  { id: "latte", label: "Latte e lattosio" },
  { id: "frutta-guscio", label: "Frutta a guscio" },
  { id: "sedano", label: "Sedano" },
  { id: "senape", label: "Senape" },
  { id: "sesamo", label: "Semi di sesamo" },
  { id: "solfiti", label: "Anidride solforosa e solfiti" },
  { id: "lupini", label: "Lupini" },
  { id: "molluschi", label: "Molluschi" },
];

export function subscribeRecipes(onChange, onError) {
  const q = query(collection(db, RECIPES_COLLECTION), orderBy("name", "asc"));
  return onSnapshot(q, (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
}

// Ingredienti di una ricetta: `{ productId, name, qty, unit }`.
//  - productId: articolo di magazzino (products.js). Nel periodo
//    transitorio può mancare (ingrediente scritto a mano): l'interfaccia lo
//    segnala come "non collegato al magazzino". Con la modalità rigorosa
//    attiva (settings/inventory.strictIngredients) è obbligatorio.
//  - qty/unit: dose per l'intera ricetta (resa = `portions` porzioni),
//    base per allergeni, food cost e, in futuro, scarico di magazzino.
// Le ricette create prima avevano `ingredients: string[]`:
// normalizeIngredients le legge entrambe.
export function normalizeIngredients(recipe) {
  return (recipe?.ingredients || []).map((i) => (typeof i === "string"
    ? { productId: null, name: i, qty: null, unit: null }
    : { productId: i.productId || null, name: i.name || "", qty: i.qty ?? null, unit: i.unit || null }));
}

export function parseIngredients(text) {
  return String(text || "").split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
}

// Allergeni della ricetta: quelli degli articoli collegati (non si possono
// "dimenticare": derivano dal magazzino) più quelli aggiunti a mano per gli
// ingredienti non ancora collegati.
export function recipeAllergens(recipe, products) {
  const fromProducts = new Set();
  for (const ing of normalizeIngredients(recipe)) {
    const p = ing.productId && products.find((x) => x.id === ing.productId);
    (p?.allergens || []).forEach((a) => fromProducts.add(a));
  }
  const manual = (recipe.allergens || []).filter((a) => !fromProducts.has(a));
  return { fromProducts: [...fromProducts], manual, all: [...fromProducts, ...manual] };
}

// Food cost: dose × prezzo per unità dell'articolo (convertendo g↔kg,
// ml↔l). `complete` è falso se manca un collegamento, una dose o un prezzo:
// il totale allora è parziale e va presentato come tale.
export function recipeCost(recipe, products, convertQty) {
  let total = 0;
  const missing = [];
  for (const ing of normalizeIngredients(recipe)) {
    const p = ing.productId && products.find((x) => x.id === ing.productId);
    const qty = p && ing.qty != null ? convertQty(Number(ing.qty), ing.unit || p.baseUnit, p.baseUnit) : null;
    if (!p || qty == null || p.unitCost == null) { missing.push(ing.name); continue; }
    total += qty * p.unitCost;
  }
  const portions = Number(recipe.portions) || 1;
  return { total, perPortion: total / portions, portions, complete: missing.length === 0, missing };
}

export async function createRecipe({ name, ingredients, allergens, shelfLifeDays, storage, portions }) {
  return addDoc(collection(db, RECIPES_COLLECTION), {
    name: name.trim(), ingredients, allergens, shelfLifeDays: Number(shelfLifeDays) || 0,
    storage: storage?.trim() || "", portions: Number(portions) || 1, createdAt: serverTimestamp(),
  });
}

export async function updateRecipe(id, patch) {
  return updateDoc(doc(db, RECIPES_COLLECTION, id), patch);
}

export async function deleteRecipe(id) {
  return deleteDoc(doc(db, RECIPES_COLLECTION, id));
}

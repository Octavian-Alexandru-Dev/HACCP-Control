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

// `ingredients` è un elenco di nomi ("Farina 00", "Uova"): la Produzione li
// abbina ai lotti disponibili in magazzino per nome prodotto.
export function parseIngredients(text) {
  return String(text || "").split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
}

export async function createRecipe({ name, ingredients, allergens, shelfLifeDays, storage }) {
  return addDoc(collection(db, RECIPES_COLLECTION), {
    name: name.trim(), ingredients, allergens, shelfLifeDays: Number(shelfLifeDays) || 0,
    storage: storage?.trim() || "", createdAt: serverTimestamp(),
  });
}

export async function updateRecipe(id, patch) {
  return updateDoc(doc(db, RECIPES_COLLECTION, id), patch);
}

export async function deleteRecipe(id) {
  return deleteDoc(doc(db, RECIPES_COLLECTION, id));
}

// Ricette (schede di produzione): ingredienti, allergeni, durata del
// prodotto finito e modalità di conservazione. Usate dalle Produzioni per
// proporre i lotti degli ingredienti in magazzino e per stampare
// l'etichetta del lotto prodotto.
import {
  collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, serverTimestamp,
} from "firebase/firestore";
import { db } from "../../firebase/firebase-db";

export const RECIPES_COLLECTION = "recipes";

// Logica pura (allergeni, ingredienti, food cost): in core/recipeLogic.js,
// condivisa con il bot.
export {
  ALLERGENS, allergenLabel, normalizeIngredients, parseIngredients, recipeAllergens, recipeCost, scaleIngredients,
} from "../../core/recipeLogic.js";

export function subscribeRecipes(onChange, onError) {
  const q = query(collection(db, RECIPES_COLLECTION), orderBy("name", "asc"));
  return onSnapshot(q, (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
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

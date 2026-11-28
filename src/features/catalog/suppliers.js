// Anagrafica fornitori: usata dal registro "Accettazione merce" e dalla
// tracciabilità (ogni lotto in ingresso porta il fornitore di provenienza).
import {
  collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, serverTimestamp, getDoc,
} from "firebase/firestore";
import { db } from "../../firebase/firebase-db";

export const SUPPLIERS_COLLECTION = "suppliers";

export function subscribeSuppliers(onChange, onError) {
  const q = query(collection(db, SUPPLIERS_COLLECTION), orderBy("name", "asc"));
  return onSnapshot(q, (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
}

export async function createSupplier({ name, vat, phone, email, products }) {
  return addDoc(collection(db, SUPPLIERS_COLLECTION), {
    name: name.trim(), vat: vat?.trim() || "", phone: phone?.trim() || "", email: email?.trim() || "",
    products: products?.trim() || "", active: true, createdAt: serverTimestamp(),
  });
}

export async function updateSupplier(id, patch) {
  return updateDoc(doc(db, SUPPLIERS_COLLECTION, id), patch);
}

export async function deleteSupplier(id) {
  return deleteDoc(doc(db, SUPPLIERS_COLLECTION, id));
}

// Nomi dei fornitori citati nelle voci di registro (Accettazione merce),
// letti una volta al momento di generare il report: il PDF resta
// autosufficiente anche se poi un fornitore viene rinominato o eliminato.
export async function fetchSupplierNames(entries) {
  const ids = [...new Set(entries.map((e) => e.values?.supplierId).filter(Boolean))];
  const docs = await Promise.all(ids.map((id) => getDoc(doc(db, SUPPLIERS_COLLECTION, id))));
  return docs.filter((d) => d.exists()).map((d) => ({ id: d.id, name: d.data().name }));
}

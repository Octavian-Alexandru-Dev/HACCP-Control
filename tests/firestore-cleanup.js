// Elimina la zona/apparecchio/mansione di test creati durante i test
// Playwright, per non lasciare residui tra test che girano in parallelo
// nello stesso run (fullyParallel: true) contro lo stesso emulatore. Usa il
// client SDK di Firebase direttamente in Node, connesso all'emulatore
// locale (mai a un progetto reale — vedi tests/global-setup.js).
//
// I test sul registro temperature/piano pulizia non hanno bisogno di un
// analogo cleanup: usano l'anagrafica seed (fissa) e asseriscono sulla
// presenza di un valore/nota specifico del singolo test, mai su un conteggio
// totale — quindi restano corretti anche se più test scrivono voci nello
// stesso giorno in parallelo.
import { signInWithEmailAndPassword } from "firebase/auth";
import { collection, query, where, getDocs, deleteDoc } from "firebase/firestore";
import { TEST_ADMIN } from "./test-env.js";
import { auth, db } from "./helpers/emulatorApp.js";

let signInPromise = null;
function ensureSignedIn() {
  if (!signInPromise) {
    signInPromise = signInWithEmailAndPassword(auth, TEST_ADMIN.email, TEST_ADMIN.password);
  }
  return signInPromise;
}

async function deleteWhere(collectionName, field, value) {
  try {
    await ensureSignedIn();
    const q = query(collection(db, collectionName), where(field, "==", value));
    const snap = await getDocs(q);
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch (err) {
    console.error(`[test cleanup] Eliminazione ${collectionName} (${field}=${value}) fallita:`, err.message || err);
  }
}

export const deleteTestZoneByName = (name) => deleteWhere("zones", "name", name);
export const deleteTestEquipmentByName = (name) => deleteWhere("equipment", "name", name);
export const deleteTestCleaningTaskByName = (name) => deleteWhere("cleaningTasks", "name", name);

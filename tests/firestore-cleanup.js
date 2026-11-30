// Elimina la zona/apparecchio/mansione di test creati durante i test
// Playwright, per non lasciare residui tra test che girano in parallelo
// nello stesso run (fullyParallel: true) contro lo stesso emulatore. Usa il
// client SDK di Firebase direttamente in Node, connesso all'emulatore
// locale (mai a un progetto reale — vedi tests/global-setup.js), con
// l'account tecnico TEST_CLEANUP: admin in modalità demo, perché le regole
// non lasciano cancellare le voci dei registri a nessun altro.
//
// I test sul registro temperature/piano pulizia non hanno bisogno di un
// analogo cleanup: usano l'anagrafica seed (fissa) e asseriscono sulla
// presenza di un valore/nota specifico del singolo test, mai su un conteggio
// totale — quindi restano corretti anche se più test scrivono voci nello
// stesso giorno in parallelo.
import { signInWithEmailAndPassword } from "firebase/auth";
import { collection, query, where, getDocs, deleteDoc } from "firebase/firestore";
import { TEST_CLEANUP } from "./test-env.js";
import { auth, db } from "./helpers/emulatorApp.js";

let signInPromise = null;
function ensureSignedIn() {
  if (!signInPromise) {
    signInPromise = signInWithEmailAndPassword(auth, TEST_CLEANUP.email, TEST_CLEANUP.password);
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
// Non conformità aperte dal ritiro di un lotto (collegate con `lotId`):
// si cercano i lotti del prodotto e si eliminano le voci che li citano.
export async function deleteTestRecallEntriesByProduct(product) {
  try {
    await ensureSignedIn();
    const lots = await getDocs(query(collection(db, "lots"), where("product", "==", product)));
    for (const l of lots.docs) await deleteWhere("registerEntries", "lotId", l.id);
  } catch (err) {
    console.error(`[test cleanup] Ritiro ${product} fallito:`, err.message || err);
  }
}

// Filet net per demo-data.spec.js: il test elimina già i dati demo che
// genera tramite il pulsante in UI, ma se fallisce prima di arrivarci
// questo cleanup evita di lasciare voci `source: "demo"` residue tra un run
// e l'altro. Nessun'altra spec scrive mai `source: "demo"`, quindi filtrare
// per source (senza vincolare a un RUN_ID) è sicuro anche in parallelo.
export const deleteDemoTemperatureLogs = () => deleteWhere("temperatureLogs", "source", "demo");
export const deleteDemoCleaningLogs = () => deleteWhere("cleaningLogs", "source", "demo");
// Lotti di un prodotto arrivati al server (le scritture dell'app non sono
// attese: prima di cambiare pagina si aspetta che il lotto ci sia).
export async function countLotsByProduct(product) {
  await ensureSignedIn();
  const snap = await getDocs(query(collection(db, "lots"), where("product", "==", product)));
  return snap.size;
}
export const deleteDemoRegisterEntries = () => deleteWhere("registerEntries", "source", "demo");

// Voci demo dei registri a modulo, per tipo: { conformi, nonConformi }.
export async function demoRegisterEntriesByType(type) {
  await ensureSignedIn();
  const snap = await getDocs(query(collection(db, "registerEntries"), where("source", "==", "demo"), where("registerType", "==", type)));
  const docs = snap.docs.map((d) => d.data());
  return { total: docs.length, nonConforming: docs.filter((d) => d.nonConforming).length };
}

// Giorni (AAAA-MM-GG, ora locale) in cui una mansione risulta fatta negli
// ultimi `days` giorni, oggi escluso. Usato da demo-data.spec.js.
export async function cleaningDaysForTask(taskName, days) {
  await ensureSignedIn();
  const tasks = await getDocs(query(collection(db, "cleaningTasks"), where("name", "==", taskName)));
  const ids = tasks.docs.map((d) => d.id);
  const snap = await getDocs(collection(db, "cleaningLogs"));
  const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const since = new Date(today); since.setDate(since.getDate() - days);
  const done = new Set();
  for (const d of snap.docs) {
    const l = d.data();
    const at = (l.recordedAt || l.createdAt)?.toDate?.();
    if (ids.includes(l.taskId) && at && at >= since && at < today) done.add(key(at));
  }
  return [...done].sort();
}

// Moduli aggiunti con i registri a modulo / tracciabilità: ogni test usa
// nomi con un RUN_ID casuale e li rimuove in afterEach.
export const deleteTestRegisterEntriesByProduct = (product) => deleteWhere("registerEntries", "values.product", product);
export const deleteTestRegisterEntriesByField = (field, value) => deleteWhere("registerEntries", `values.${field}`, value);
export const deleteTestLotsByProduct = (product) => deleteWhere("lots", "product", product);
// Lotti di produzione della ricetta seed: magazzino.spec e traceability.spec
// la producono entrambi in parallelo, quindi ognuno cancella solo i propri
// (riconosciuti da un campo in più), mai quelli dell'altro.
export async function deleteTestLotsByProductAnd(product, field, value) {
  try {
    await ensureSignedIn();
    const snap = await getDocs(query(collection(db, "lots"), where("product", "==", product), where(field, "==", value)));
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch (err) {
    console.error(`[test cleanup] Eliminazione lotti ${product} (${field}=${value}) fallita:`, err.message || err);
  }
}
export const deleteTestSupplierByName = (name) => deleteWhere("suppliers", "name", name);
export const deleteTestRecipeByName = (name) => deleteWhere("recipes", "name", name);
export const deleteTestRegisterEntriesByType = (type) => deleteWhere("registerEntries", "registerType", type);

// Scrive una lettura "arrivata in ritardo" al server (rilevata offline):
// recordedAt nel passato, createdAt all'ora di ricezione. Restituisce l'id
// per poterla eliminare. Usato da report-export.spec.js.
export async function writeLateTemperatureLog({ equipmentId, zoneId, value, minutesAgo, userName }) {
  const { doc, setDoc, deleteDoc, Timestamp, serverTimestamp, collection } = await import("firebase/firestore");
  await ensureSignedIn();
  const ref = doc(collection(db, "temperatureLogs"));
  await setDoc(ref, {
    equipmentId, zoneId, value, slot: "apertura", source: "manual", outOfRange: false, correctiveNote: null,
    userId: auth.currentUser.uid, userName,
    recordedAt: Timestamp.fromDate(new Date(Date.now() - minutesAgo * 60_000)),
    createdAt: serverTimestamp(),
  });
  return () => deleteDoc(ref);
}

// Avvisi salvati sull'account (hints), per aspettarne la scrittura.
export async function hintsByName(name) {
  await ensureSignedIn();
  const snap = await getDocs(query(collection(db, "haccpStaff"), where("name", "==", name)));
  return snap.docs[0]?.data().hints || {};
}

// Toglie gli avvisi rimandati o spenti (hints) di un utente, cercato per
// nome. Usato da home-banner.spec.js.
export async function resetHintsByName(name) {
  const { updateDoc } = await import("firebase/firestore");
  try {
    await ensureSignedIn();
    const snap = await getDocs(query(collection(db, "haccpStaff"), where("name", "==", name)));
    await Promise.all(snap.docs.map((d) => updateDoc(d.ref, { hints: {} })));
  } catch (err) {
    console.error(`[test cleanup] Reset avvisi di ${name} fallito:`, err.message || err);
  }
}

// Riporta all'ordine predefinito la barra laterale di un utente (navPrefs
// nel suo haccpStaff/{uid}), cercato per nome. Usato da home-nav.spec.js.
export async function resetNavPrefsByName(name) {
  const { updateDoc } = await import("firebase/firestore");
  try {
    await ensureSignedIn();
    const snap = await getDocs(query(collection(db, "haccpStaff"), where("name", "==", name)));
    await Promise.all(snap.docs.map((d) => updateDoc(d.ref, { navPrefs: null })));
  } catch (err) {
    console.error("[test cleanup] Reset navPrefs fallito:", err.message || err);
  }
}
// Riporta al tema predefinito un utente (appearance nel suo haccpStaff/{uid}),
// cercato per nome. Usato da settings.spec.js.
export async function resetAppearanceByName(name) {
  const { updateDoc } = await import("firebase/firestore");
  try {
    await ensureSignedIn();
    const snap = await getDocs(query(collection(db, "haccpStaff"), where("name", "==", name)));
    await Promise.all(snap.docs.map((d) => updateDoc(d.ref, { appearance: null })));
  } catch (err) {
    console.error("[test cleanup] Reset appearance fallito:", err.message || err);
  }
}

// Aspetto salvato sul server per un utente (settings.spec.js).
export async function appearanceByName(name) {
  await ensureSignedIn();
  const snap = await getDocs(query(collection(db, "haccpStaff"), where("name", "==", name)));
  return snap.docs[0]?.data().appearance || null;
}

// settings/inventory.strictIngredients sul server (magazzino-rigoroso.spec.js).
export async function strictIngredientsOnServer() {
  const { getDoc, doc } = await import("firebase/firestore");
  await ensureSignedIn();
  const snap = await getDoc(doc(db, "settings", "inventory"));
  return snap.exists() ? snap.data().strictIngredients === true : false;
}

export const deleteTestProductByName = (name) => deleteWhere("products", "name", name);

// Toglie la firma salvata da un utente (cercato per nome): profile-signature.spec.js.
export async function resetSignatureByName(name) {
  const { updateDoc } = await import("firebase/firestore");
  try {
    await ensureSignedIn();
    const snap = await getDocs(query(collection(db, "haccpStaff"), where("name", "==", name)));
    await Promise.all(snap.docs.map((d) => updateDoc(d.ref, { signatureUrl: null })));
  } catch (err) {
    console.error("[test cleanup] Reset firma fallito:", err.message || err);
  }
}

// Torna al logo predefinito (settings/branding): branding.spec.js.
export async function resetBranding() {
  const { doc, deleteDoc } = await import("firebase/firestore");
  try {
    await ensureSignedIn();
    await deleteDoc(doc(db, "settings", "branding"));
  } catch (err) {
    console.error("[test cleanup] Reset logo fallito:", err.message || err);
  }
}

// Quante voci di un registro risultano sul server (non nella cache del
// browser): per aspettare che una scrittura non attesa sia arrivata.
export async function countRegisterEntriesByType(type) {
  await ensureSignedIn();
  const snap = await getDocs(query(collection(db, "registerEntries"), where("registerType", "==", type)));
  return snap.size;
}

// Modalità demo di un utente (staff.demoMode), cercato per nome. Usato da
// demo-data.spec.js per spegnerla sempre a fine test.
export async function setDemoModeByName(name, enabled) {
  const { updateDoc } = await import("firebase/firestore");
  await ensureSignedIn();
  const snap = await getDocs(query(collection(db, "haccpStaff"), where("name", "==", name)));
  await Promise.all(snap.docs.map((d) => updateDoc(d.ref, { demoMode: !!enabled })));
}

// Lettura firmata da un altro utente (per nome) e ricevuta `minutesAgo`
// minuti fa, nella fascia proposta adesso: si scrive solo con la modalità
// demo dell'account tecnico (le regole non lo permettono a nessun altro).
// Restituisce la funzione che la elimina. Usato da temperature-check.spec.js.
export async function writeTemperatureLogAs({ authorName, equipmentId, zoneId, value, minutesAgo = 0 }) {
  const { doc, setDoc, deleteDoc, Timestamp } = await import("firebase/firestore");
  const { slotForTime } = await import("../src/core/temperatureGrid.js");
  await ensureSignedIn();
  const staff = await getDocs(query(collection(db, "haccpStaff"), where("name", "==", authorName)));
  const at = Timestamp.fromDate(new Date(Date.now() - minutesAgo * 60_000));
  const ref = doc(collection(db, "temperatureLogs"));
  await setDoc(ref, {
    equipmentId, zoneId, value, slot: slotForTime(new Date()), source: "manual", outOfRange: false, correctiveNote: null,
    userId: staff.docs[0].id, userName: authorName, recordedAt: at, createdAt: at,
  });
  return () => deleteDoc(ref);
}

// Documenti di controllo dell'ambiente (demo/progetto, demo/installazione):
// l'app non può crearli, quindi si scrivono con l'accesso amministrativo
// dell'emulatore (token "owner", come il seed). Usati solo da
// installazione.spec.js, che gira da solo dopo tutti gli altri.
const OWNER_REST = "http://localhost:8080/v1/projects/demo-haccp-test/databases/(default)/documents";
const ownerFetch = (path, init = {}) => fetch(`${OWNER_REST}/${path}`, {
  ...init, headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
});

async function setOwnerDoc(path, on, note) {
  const res = on
    ? await ownerFetch(path, { method: "PATCH", body: JSON.stringify({ fields: { note: { stringValue: note } } }) })
    : await ownerFetch(path, { method: "DELETE" });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
}

export const setInstallModeDoc = (on) => setOwnerDoc("demo/installazione", on, "Modalità installazione (test).");
export const setDemoProjectDoc = (on) => setOwnerDoc("demo/progetto", on, "Progetto di demo: la modalità demo è disponibile.");
export async function ownerDocExists(path) {
  return (await ownerFetch(path)).ok;
}

// Una lettura di ieri: demo (source "demo", come la scrive il generatore)
// o, con source "manual", una registrazione vera. Restituisce l'id.
export async function writeDemoTemperatureLogAsOwner(source = "demo") {
  const at = new Date(Date.now() - 24 * 3600_000).toISOString();
  const fields = {
    equipmentId: { stringValue: "eq-frigo-carni" }, zoneId: { stringValue: "zone-cucina" }, value: { doubleValue: 2.5 },
    slot: { stringValue: "ore-10" }, source: { stringValue: source }, outOfRange: { booleanValue: false },
    correctiveNote: { nullValue: null }, userId: { stringValue: "demo" }, userName: { stringValue: "Installazione test" },
    recordedAt: { timestampValue: at }, createdAt: { timestampValue: at },
  };
  const res = await ownerFetch("temperatureLogs", { method: "POST", body: JSON.stringify({ fields }) });
  if (!res.ok) throw new Error(`temperatureLogs: ${res.status} ${await res.text()}`);
  return (await res.json()).name.split("/").pop();
}

export async function countDemoTemperatureLogs() {
  await ensureSignedIn();
  return (await getDocs(query(collection(db, "temperatureLogs"), where("source", "==", "demo")))).size;
}

// Apparecchio aggiunto "a mano" in anagrafica (come dall'app, account
// admin), nella zona con quel nome. Usato da piano-haccp.spec.js per il
// piano aggiornato dall'anagrafica.
export async function createTestEquipment({ name, zoneName, tMin, tMax }) {
  const { addDoc } = await import("firebase/firestore");
  await ensureSignedIn();
  const zone = (await getDocs(query(collection(db, "zones"), where("name", "==", zoneName)))).docs[0];
  if (!zone) throw new Error(`Zona "${zoneName}" non trovata`);
  await addDoc(collection(db, "equipment"), { name, zoneId: zone.id, tMin, tMax, kind: "", active: true });
}

// uid di un account di prova (Auth dell'emulatore), senza aprire una sessione.
export async function uidOf(account) {
  const res = await fetch("http://localhost:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: account.email, password: account.password, returnSecureToken: true }),
  });
  if (!res.ok) throw new Error(`login ${account.email}: ${res.status}`);
  return (await res.json()).localId;
}

// Notifiche push: dispositivi (haccpPushTokens) e invii (haccpPushRuns).
const str = (v) => ({ stringValue: String(v) });
export async function setPushTokenAsOwner(id, { token, uid, name, device = "Test" }) {
  const res = await ownerFetch(`haccpPushTokens/${id}`, {
    method: "PATCH", body: JSON.stringify({ fields: { token: str(token), uid: str(uid), name: str(name), device: str(device) } }),
  });
  if (!res.ok) throw new Error(`haccpPushTokens/${id}: ${res.status} ${await res.text()}`);
}

export async function listAsOwner(collectionName) {
  const res = await ownerFetch(`${collectionName}?pageSize=300`);
  if (!res.ok) throw new Error(`${collectionName}: ${res.status}`);
  const docs = (await res.json()).documents || [];
  return docs.map((d) => ({
    id: d.name.split("/").pop(),
    ...Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, Object.values(v)[0]])),
  }));
}

export async function clearAsOwner(collectionName) {
  for (const d of await listAsOwner(collectionName)) await ownerFetch(`${collectionName}/${d.id}`, { method: "DELETE" });
}

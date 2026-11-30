// Regole di sicurezza (firestore.rules), provate contro l'emulatore con
// account veri: ogni utente ha la sua connessione, come un dispositivo
// diverso. Contratto: chi non è nel personale non vede nulla; il ruolo lo
// assegna solo un admin; l'anagrafica la scrive solo l'admin; le voci dei
// registri sono firmate da chi è collegato, ricevute all'ora del server,
// correggibili solo dall'autore entro 15 minuti e mai cancellabili, salvo
// la modalità demo in un progetto di demo.
import { test, expect } from "@playwright/test";
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from "firebase/auth";
import {
  getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where,
  serverTimestamp, Timestamp,
} from "firebase/firestore";
import { TEST_ADMIN, TEST_OPERATOR, TEST_NO_ROLE, TEST_CLEANUP, TEST_CASSA } from "./test-env";

const RUN_ID = Math.floor(Math.random() * 1e6);
let n = 0;

async function as(account) {
  const app = initializeApp({ apiKey: "demo-key", projectId: "demo-haccp-test" }, `regole-${RUN_ID}-${n++}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, "http://localhost:9099", { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, "localhost", 8080);
  const cred = await signInWithEmailAndPassword(auth, account.email, account.password);
  const staff = await getDoc(doc(db, "haccpStaff", cred.user.uid));
  return { db, uid: cred.user.uid, name: staff.data()?.name };
}

const allowed = (p) => expect(p).resolves.not.toThrow();
const denied = (p) => expect(p).rejects.toMatchObject({ code: "permission-denied" });

const reading = (who, extra = {}) => ({
  equipmentId: "eq-frigo-carni", zoneId: "zone-cucina", value: 3, slot: "ore-10", source: "manual",
  outOfRange: false, correctiveNote: null, userId: who.uid, userName: who.name,
  recordedAt: Timestamp.now(), createdAt: serverTimestamp(), ...extra,
});

test.describe("Regole di sicurezza", () => {
  let admin; let op; let noRole; let demo;
  test.beforeAll(async () => {
    [admin, op, noRole, demo] = await Promise.all([as(TEST_ADMIN), as(TEST_OPERATOR), as(TEST_NO_ROLE), as(TEST_CLEANUP)]);
  });

  test("chi non è nel personale non legge e non scrive nulla", async () => {
    await denied(getDoc(doc(noRole.db, "zones", "zone-cucina")));
    await denied(setDoc(doc(collection(noRole.db, "temperatureLogs")), reading(noRole, { userName: "Nessuno" })));
    await denied(setDoc(doc(noRole.db, "haccpStaff", noRole.uid), { name: "Io", role: "admin" }));
  });

  test("il ruolo lo assegna solo un admin; del proprio profilo si cambiano solo le preferenze", async () => {
    await denied(updateDoc(doc(op.db, "haccpStaff", op.uid), { role: "admin" }));
    await denied(updateDoc(doc(op.db, "haccpStaff", op.uid), { name: "Altro nome" }));
    await allowed(updateDoc(doc(op.db, "haccpStaff", op.uid), { appearance: { theme: "minimal", mode: "auto" } }));
    // Avvisi della Home rimandati o spenti: li sceglie ognuno per sé.
    await allowed(updateDoc(doc(op.db, "haccpStaff", op.uid), { "hints.importaManuale": "mai" }));
    await denied(updateDoc(doc(op.db, "haccpStaff", admin.uid), { role: "operatore" }));
  });

  test("l'anagrafica e le impostazioni le scrive solo l'admin", async () => {
    await allowed(getDoc(doc(op.db, "equipment", "eq-frigo-carni")));
    await denied(updateDoc(doc(op.db, "equipment", "eq-frigo-carni"), { tMax: 40 }));
    await denied(setDoc(doc(op.db, "settings", "modules"), { cotture: false }, { merge: true }));
    await allowed(updateDoc(doc(admin.db, "equipment", "eq-frigo-carni"), { tMax: 4 }));
  });

  test("una voce è firmata da chi è collegato e ricevuta all'ora del server", async () => {
    await allowed(setDoc(doc(collection(op.db, "temperatureLogs")), reading(op)));
    await denied(setDoc(doc(collection(op.db, "temperatureLogs")), reading(op, { userId: admin.uid, userName: admin.name })));
    await denied(setDoc(doc(collection(op.db, "temperatureLogs")), reading(op, { userName: "Qualcun altro" })));
    await denied(setDoc(doc(collection(op.db, "temperatureLogs")), reading(op, { createdAt: Timestamp.fromMillis(Date.now() - 3600_000) })));
  });

  test("entro 15 minuti la corregge solo l'autore, tracciata; nessuno la cancella", async () => {
    const ref = doc(collection(op.db, "temperatureLogs"));
    await setDoc(ref, reading(op));
    const correction = { value: 2.5, original: { value: 3 }, editedAt: serverTimestamp(), editedBy: op.uid, editedByName: op.name };
    await denied(updateDoc(doc(admin.db, "temperatureLogs", ref.id), { ...correction, editedBy: admin.uid, editedByName: admin.name }));
    await denied(updateDoc(ref, { value: 2.5 })); // senza chi e quando
    await denied(updateDoc(ref, { ...correction, userName: "Altro" })); // l'autore non cambia
    await allowed(updateDoc(ref, correction));
    await denied(deleteDoc(ref));
    await denied(deleteDoc(doc(admin.db, "temperatureLogs", ref.id)));
  });

  test("dopo 15 minuti la voce non si modifica più", async () => {
    // Voce ricevuta 20 minuti fa, scritta con la modalità demo (unico modo
    // per avere un'ora di ricezione nel passato), firmata dall'operatore.
    const ref = doc(collection(demo.db, "temperatureLogs"));
    await setDoc(ref, reading(op, { createdAt: Timestamp.fromMillis(Date.now() - 20 * 60_000) }));
    await denied(updateDoc(doc(op.db, "temperatureLogs", ref.id), {
      value: 1, original: { value: 3 }, editedAt: serverTimestamp(), editedBy: op.uid, editedByName: op.name,
    }));
    // Modalità demo in un progetto di demo: si modifica e si cancella.
    await allowed(updateDoc(ref, { value: 1 }));
    await allowed(deleteDoc(ref));
  });

  test("la cassa del menù legge apparecchi, pulizie, impostazioni e registri, ma non scrive nulla", async () => {
    const cassa = await as(TEST_CASSA);
    await allowed(getDoc(doc(cassa.db, "equipment", "eq-frigo-carni")));
    await allowed(getDocs(collection(cassa.db, "cleaningTasks")));
    await allowed(getDoc(doc(cassa.db, "settings", "modules")));
    await allowed(getDocs(query(collection(cassa.db, "temperatureLogs"), where("recordedAt", ">=", Timestamp.fromMillis(Date.now() - 86400_000)))));
    await allowed(getDocs(collection(cassa.db, "cleaningLogs")));
    await allowed(getDocs(collection(cassa.db, "registerEntries")));
    // Nessuna scrittura, e niente oltre ciò che serve allo scontrino.
    await denied(setDoc(doc(collection(cassa.db, "temperatureLogs")), reading(cassa)));
    await denied(setDoc(doc(collection(cassa.db, "registerEntries")), { registerType: "cotture", userId: cassa.uid, userName: cassa.name, recordedAt: Timestamp.now(), createdAt: serverTimestamp() }));
    await denied(setDoc(doc(cassa.db, "settings", "modules"), { cotture: false }, { merge: true }));
    await denied(getDoc(doc(cassa.db, "zones", "zone-cucina")));
    await denied(getDocs(collection(cassa.db, "lots")));
  });

  test("la modalità demo non si può attivare creando il documento di progetto", async () => {
    await denied(setDoc(doc(admin.db, "demo", "progetto"), { note: "x" }));
    await denied(deleteDoc(doc(admin.db, "demo", "progetto")));
    await denied(setDoc(doc(admin.db, "demo", "altro"), { note: "x" }));
  });

  test("una non conformità si chiude, ma il resto della voce non cambia", async () => {
    const ref = doc(collection(op.db, "registerEntries"));
    await setDoc(ref, {
      registerType: "nonconformita", values: { area: `Regole ${RUN_ID}`, description: "Prova", status: "aperta" },
      nonConforming: true, reasons: ["aperta"], correctiveNote: "x", lotId: null, controlId: null, source: "manual",
      userId: op.uid, userName: op.name, recordedAt: Timestamp.now(), createdAt: serverTimestamp(),
    });
    await denied(updateDoc(doc(admin.db, "registerEntries", ref.id), { "values.description": "Riscritta" }));
    await allowed(updateDoc(doc(admin.db, "registerEntries", ref.id), { "values.status": "chiusa", closedBy: admin.name, closedAt: serverTimestamp() }));
    await denied(updateDoc(doc(admin.db, "registerEntries", ref.id), { "values.status": "aperta" }));
    await allowed(deleteDoc(doc(demo.db, "registerEntries", ref.id)));
  });

  test("lotti: si chiudono con chi e quando, non si cancellano", async () => {
    const ref = doc(collection(op.db, "lots"));
    await allowed(setDoc(ref, { code: `R-${RUN_ID}`, product: "Prova regole", status: "disponibile", ingredientLotIds: [], recordedAt: Timestamp.now(), createdAt: serverTimestamp() }));
    await denied(updateDoc(ref, { product: "Altro" }));
    await allowed(updateDoc(ref, { status: "esaurito", statusBy: op.name, statusAt: serverTimestamp() }));
    await denied(deleteDoc(ref));
    await allowed(deleteDoc(doc(demo.db, "lots", ref.id)));
  });

  test("notifiche: ognuno attiva i propri dispositivi; l'admin li vede e li toglie; gli invii li scrive solo lo script", async () => {
    const mine = (who, extra = {}) => ({ token: `t-${who.uid}`, uid: who.uid, name: who.name || "Nessuno", device: "Test", createdAt: serverTimestamp(), ...extra });
    const opRef = doc(op.db, "haccpPushTokens", `regole-op-${RUN_ID}`);
    await allowed(setDoc(opRef, mine(op)));
    await denied(setDoc(doc(op.db, "haccpPushTokens", `regole-finto-${RUN_ID}`), mine(op, { uid: admin.uid })));
    await denied(setDoc(doc(op.db, "haccpPushTokens", `regole-extra-${RUN_ID}`), mine(op, { role: "admin" })));
    await denied(setDoc(doc(noRole.db, "haccpPushTokens", `regole-nr-${RUN_ID}`), mine(noRole)));
    await allowed(getDoc(opRef));
    const adminRef = doc(admin.db, "haccpPushTokens", `regole-admin-${RUN_ID}`);
    await allowed(setDoc(adminRef, mine(admin)));
    await denied(getDoc(doc(op.db, "haccpPushTokens", adminRef.id)));
    await denied(getDocs(collection(op.db, "haccpPushTokens")));
    await allowed(getDocs(collection(admin.db, "haccpPushTokens")));
    await denied(setDoc(doc(op.db, "haccpPushTokens", adminRef.id), mine(op)));
    await denied(deleteDoc(doc(op.db, "haccpPushTokens", adminRef.id)));
    await allowed(deleteDoc(doc(admin.db, "haccpPushTokens", opRef.id)));
    await allowed(deleteDoc(adminRef));
    await denied(setDoc(doc(admin.db, "haccpPushRuns", `regole-${RUN_ID}`), { mode: "prova" }));
    await allowed(getDocs(collection(admin.db, "haccpPushRuns")));
    await denied(getDocs(collection(op.db, "haccpPushRuns")));
  });
});

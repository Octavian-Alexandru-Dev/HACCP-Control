import { test, expect } from "@playwright/test";
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from "firebase/auth";
import {
  getFirestore, connectFirestoreEmulator, doc, setDoc, deleteDoc, collection, serverTimestamp, Timestamp, getDoc,
} from "firebase/firestore";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_ADMIN, TEST_OPERATOR, TEST_CLEANUP } from "./test-env";
import {
  setInstallModeDoc, setDemoProjectDoc, ownerDocExists, writeDemoTemperatureLogAsOwner, countDemoTemperatureLogs,
} from "./firestore-cleanup";

// Modalità installazione (src/app/installMode.js): nel progetto del locale,
// mentre lo si configura, il documento demo/installazione (creato solo a
// mano dalla console) sblocca i dati demo e le correzioni come in un
// progetto di demo, senza banner (tolto su richiesta del titolare: lo
// stato è in Impostazioni → Dati demo); l'admin la termina dall'app, che
// rimuove le sole voci demo e il documento: anagrafica e registrazioni a
// mano restano. Gira nel
// progetto Playwright "installazione", da solo e per ultimo.
test.describe.configure({ mode: "serial" });

const PROD = "http://localhost:4174"; // build di produzione (senza VITE_DEMO_MODE)
const RUN_ID = Math.floor(Math.random() * 1e6);
let n = 0;

async function as(account) {
  const app = initializeApp({ apiKey: "demo-key", projectId: "demo-haccp-test" }, `installazione-${RUN_ID}-${n++}`);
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

test.afterAll(async () => {
  await setInstallModeDoc(false).catch(() => {});
  await setDemoProjectDoc(true);
});

test("regole: nel progetto del locale solo l'installazione sblocca le cancellazioni; l'app la spegne ma non la accende", async () => {
  // Come in produzione: nessun documento di demo.
  await setDemoProjectDoc(false);
  await setInstallModeDoc(false).catch(() => {});
  try {
    const tech = await as(TEST_CLEANUP); // admin con la modalità demo accesa
    const admin = await as(TEST_ADMIN);
    const op = await as(TEST_OPERATOR);
    const ref = doc(collection(tech.db, "temperatureLogs"));
    await setDoc(ref, {
      equipmentId: "eq-frigo-carni", zoneId: "zone-cucina", value: 3, slot: "ore-10", source: "manual",
      outOfRange: false, correctiveNote: null, userId: tech.uid, userName: tech.name,
      recordedAt: Timestamp.now(), createdAt: serverTimestamp(),
    });

    await denied(deleteDoc(ref));
    await denied(setDoc(doc(admin.db, "demo", "installazione"), { note: "x" }));

    await setInstallModeDoc(true);
    await allowed(deleteDoc(ref));
    await denied(setDoc(doc(admin.db, "demo", "installazione"), { note: "modifica" }));
    await denied(deleteDoc(doc(op.db, "demo", "installazione")));
    await denied(deleteDoc(doc(admin.db, "demo", "progetto")));
    await allowed(deleteDoc(doc(admin.db, "demo", "installazione")));
    expect(await ownerDocExists("demo/installazione")).toBe(false);
  } finally {
    await setDemoProjectDoc(true);
  }
});

test("build di produzione: nessun banner, dati demo per l'admin, Termina installazione toglie solo le voci demo", async ({ browser }) => {
  test.setTimeout(60_000);
  await setInstallModeDoc(true);
  await writeDemoTemperatureLogAsOwner();
  const manualId = await writeDemoTemperatureLogAsOwner("manual"); // registrata a mano durante l'installazione
  expect(await countDemoTemperatureLogs()).toBeGreaterThan(0);

  // Operatore: nessun banner, nessun generatore.
  const opPage = await (await browser.newContext()).newPage();
  await opPage.goto(`${PROD}/`);
  await staffLogin(opPage, TEST_OPERATOR);
  await expect(opPage.getByTestId("todo-card")).toBeVisible({ timeout: 15_000 });
  await expect(opPage.getByRole("region", { name: "Modalità installazione" })).toHaveCount(0);
  await expect(opPage.getByText(/Modalità installazione/)).toHaveCount(0);
  await opPage.goto(`${PROD}/?sezione=demo`);
  await expect(opPage.getByTestId("todo-card")).toBeVisible({ timeout: 15_000 });

  // Admin: nessun banner; lo stato è in Impostazioni → Dati demo.
  const page = await (await browser.newContext()).newPage();
  await page.goto(`${PROD}/`);
  await staffLogin(page, TEST_ADMIN);
  await expect(page.getByTestId("todo-card")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("region", { name: "Modalità installazione" })).toHaveCount(0);
  await page.goto(`${PROD}/?sezione=impostazioni`);
  const demo = page.getByRole("region", { name: "Dati demo" });
  await expect(demo).toContainText(/Modalità installazione attiva/, { timeout: 15_000 });

  // Il generatore c'è, come nell'ambiente di demo.
  await demo.getByRole("button", { name: "Apri i dati demo" }).click();
  await expect(page).toHaveURL(/sezione=demo/);
  await expect(page.getByRole("region", { name: "Modalità demo" })).toBeVisible();
  await page.getByRole("button", { name: "Torna indietro" }).first().click();

  // Conferma prima di terminare, con cosa si toglie e cosa resta; "Annulla" non cambia nulla.
  await demo.getByRole("button", { name: "Termina installazione" }).click();
  const confirm = demo.getByRole("group", { name: "Conferma termine installazione" });
  await expect(confirm).toContainText("Si tolgono solo le registrazioni generate come demo");
  await expect(confirm).toContainText("Restano anagrafica");
  await expect(confirm).toContainText("tutto quello registrato a mano");
  await confirm.getByRole("button", { name: "Annulla" }).click();
  await expect(confirm).toHaveCount(0);
  expect(await ownerDocExists("demo/installazione")).toBe(true);

  await demo.getByRole("button", { name: "Termina installazione" }).click();
  await demo.getByRole("button", { name: "Sì, rimuovi i dati demo e termina" }).click();
  await expect(demo.getByRole("status")).toContainText(/Installazione terminata: \d+ voc(e|i) demo rimoss(a|e)/, { timeout: 15_000 });
  await expect(demo).toContainText(/solo nell'ambiente di demo/i);
  await expect(demo.getByRole("button", { name: "Apri i dati demo" })).toHaveCount(0);
  await expect.poll(() => ownerDocExists("demo/installazione")).toBe(false);
  await expect.poll(countDemoTemperatureLogs).toBe(0);
  // Restano la registrazione a mano e l'anagrafica.
  expect(await ownerDocExists(`temperatureLogs/${manualId}`)).toBe(true);
  expect(await ownerDocExists("equipment/eq-frigo-carni")).toBe(true);
});

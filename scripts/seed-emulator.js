// Popola gli emulatori Firebase locali (Auth + Firestore, vedi
// docker-compose.emulator.yml) con un'anagrafica demo (zone, apparecchiature,
// mansioni di pulizia) e due account di test (admin/operatore), così l'app e
// la suite Playwright funzionano da subito senza un vero progetto Firebase.
// Idempotente: rieseguibile senza duplicare nulla (stesse email fisse,
// stessi id di documento).
//
// Uso: npm run seed:emulator (richiede gli emulatori già avviati, vedi
// npm run emulators:up).
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, doc, setDoc } from "firebase/firestore";

const app = initializeApp({ apiKey: "demo-key", projectId: "demo-haccp-test" });
const auth = getAuth(app);
const db = getFirestore(app);
connectAuthEmulator(auth, "http://localhost:9099", { disableWarnings: true });
connectFirestoreEmulator(db, "localhost", 8080);

export const SEED_ACCOUNTS = {
  admin: { email: "admin@test.local", password: "Test1234!", name: "Admin di test", role: "admin" },
  operatore: { email: "operatore@test.local", password: "Test1234!", name: "Operatore di test", role: "operatore" },
  // Nessun documento staff/{uid}: usato per testare lo stato "no-role" di
  // useStaffSession (staff-shared.jsx).
  noRole: { email: "norole@test.local", password: "Test1234!" },
};

export const SEED_ZONES = {
  "zone-cucina": { name: "Cucina", order: 0 },
  "zone-bar": { name: "Bar", order: 1 },
  "zone-magazzino": { name: "Magazzino", order: 2 },
};

export const SEED_EQUIPMENT = {
  "eq-frigo-carni": { name: "Frigo carni", zoneId: "zone-cucina", tMin: 0, tMax: 4, active: true },
  "eq-freezer": { name: "Freezer", zoneId: "zone-cucina", tMin: -22, tMax: -18, active: true },
  "eq-frigo-bar": { name: "Frigo bar", zoneId: "zone-bar", tMin: 2, tMax: 6, active: true },
};

export const SEED_CLEANING_TASKS = {
  "task-banco-lavoro": {
    name: "Sanificazione banco lavoro", zoneId: "zone-cucina", frequency: "giornaliera",
    product: "Sgrassante alcalino", dwellTime: "5 minuti", ppe: "Guanti", active: true,
  },
  "task-cella-frigo": {
    name: "Pulizia cella frigorifera", zoneId: "zone-cucina", frequency: "settimanale",
    product: "Detergente neutro", dwellTime: "10 minuti", ppe: "Guanti, mascherina", active: true,
  },
};

// Il container passa da "healthy" (healthcheck su Firestore+Auth) a
// effettivamente pronto a rispondere con un margine di qualche istante:
// qualche tentativo con backoff evita un fallimento raro per timing invece
// di un vero problema di connessione.
async function withRetry(fn, attempts = 5) {
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i === attempts) throw err;
      await new Promise((r) => setTimeout(r, 1000 * i));
    }
  }
}

async function ensureUser({ email, password }) {
  return withRetry(async () => {
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      return cred.user.uid;
    } catch (err) {
      if (err.code === "auth/email-already-in-use") {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        return cred.user.uid;
      }
      throw err;
    }
  });
}

async function main() {
  const uids = {};
  for (const [key, account] of Object.entries(SEED_ACCOUNTS)) {
    const uid = await ensureUser(account);
    uids[key] = uid;
    if (account.role) {
      await withRetry(() => setDoc(doc(db, "staff", uid), { name: account.name, role: account.role }));
    }
  }

  for (const [id, zone] of Object.entries(SEED_ZONES)) {
    await withRetry(() => setDoc(doc(db, "zones", id), zone));
  }
  for (const [id, equipment] of Object.entries(SEED_EQUIPMENT)) {
    await withRetry(() => setDoc(doc(db, "equipment", id), equipment));
  }
  for (const [id, task] of Object.entries(SEED_CLEANING_TASKS)) {
    await withRetry(() => setDoc(doc(db, "cleaningTasks", id), task));
  }

  console.log("[seed-emulator] Fatto:", uids);
  console.log("");
  console.log("Credenziali di accesso (emulatore locale — vedi npm run dev:local):");
  for (const account of Object.values(SEED_ACCOUNTS)) {
    if (!account.role) continue; // account solo per test automatici, non per l'uso interattivo
    console.log(`  ${account.role.padEnd(9)} → ${account.email} / ${account.password}`);
  }
  console.log("");
  process.exit(0);
}

main().catch((err) => {
  console.error("[seed-emulator] Fallito:", err);
  process.exit(1);
});

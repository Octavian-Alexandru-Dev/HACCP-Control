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

const app = initializeApp({ apiKey: "demo-key", projectId: "demo-haccp-test" });
const auth = getAuth(app);
connectAuthEmulator(auth, "http://localhost:9099", { disableWarnings: true });

export const SEED_ACCOUNTS = {
  admin: { email: "admin@test.local", password: "Test1234!", name: "Valentin", role: "admin" },
  operatore: { email: "operatore@test.local", password: "Test1234!", name: "Operatore di test", role: "operatore" },
  // Nessun documento haccpStaff/{uid}: usato per testare lo stato "no-role" di
  // useStaffSession (staff-shared.jsx).
  noRole: { email: "norole@test.local", password: "Test1234!" },
  // Account con nome utente, come quelli creati dal menù: si entra con "cuoco".
  username: { email: "cuoco@staff.masseria.local", password: "Test1234!", name: "Cuoco di test", role: "operatore" },
  // Solo per la pulizia tra un test e l'altro (tests/firestore-cleanup.js):
  // admin in modalità demo, l'unico modo per cancellare voci di registro.
  // Account della cassa del menù: legge i registri, non scrive (regole).
  cassa: { email: "cassa@test.local", password: "Test1234!", name: "Cassa", role: "cassa", technical: true },
  pulizia: { email: "pulizia@test.local", password: "Test1234!", name: "Pulizia test", role: "admin", demoMode: true, technical: true },
};

// Le regole (firestore.rules) non lasciano creare il primo admin né i dati
// di partenza dall'app: il seed scrive con l'accesso amministrativo
// dell'emulatore (token "owner"), che le salta. Solo emulatore.
const FIRESTORE_REST = "http://localhost:8080/v1/projects/demo-haccp-test/databases/(default)/documents";

function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
}

async function adminSet(path, data) {
  const res = await fetch(`${FIRESTORE_REST}/${path}`, {
    method: "PATCH",
    headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
    body: JSON.stringify({ fields: toValue(data).mapValue.fields }),
  });
  if (!res.ok) throw new Error(`Seed ${path}: ${res.status} ${await res.text()}`);
}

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

export const SEED_SUPPLIERS = {
  "sup-caseificio": { name: "Caseificio Aspromonte", vat: "01234567890", phone: "0966 000000", email: "", products: "Latticini", active: true },
  "sup-macelleria": { name: "Macelleria della Piana", vat: "09876543210", phone: "", email: "", products: "Carni fresche", active: true },
};

// Date relative a oggi, così un lotto "in scadenza" resta tale a
// prescindere dal giorno in cui gira il seed.
function isoInDays(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const SEED_LOTS = {
  "lot-mozzarella": {
    origin: "ingresso", code: "MZ-2411", product: "Mozzarella fior di latte", productId: "prod-mozzarella", supplierId: "sup-caseificio",
    expiry: isoInDays(2), quantity: "5 kg", status: "disponibile", ingredientLotIds: [], userName: "Valentin",
  },
  "lot-macinato": {
    origin: "ingresso", code: "CM-7781", product: "Carne macinata", productId: "prod-macinato", supplierId: "sup-macelleria",
    expiry: isoInDays(4), quantity: "8 kg", status: "disponibile", ingredientLotIds: [], userName: "Valentin",
  },
  "lot-passata": {
    origin: "ingresso", code: "PP-0091", product: "Passata di pomodoro", productId: "prod-passata", supplierId: "sup-caseificio",
    expiry: isoInDays(300), quantity: "12 bottiglie", status: "disponibile", ingredientLotIds: [], userName: "Valentin",
  },
};

// Articoli di magazzino (predisposizione Magazzino): ingredienti delle
// ricette, con prezzo e allergeni; i lotti demo sono collegati a questi.
export const SEED_PRODUCTS = {
  "prod-macinato": { name: "Carne macinata", category: "Carni", baseUnit: "kg", allergens: [], supplierId: "sup-macelleria", unitCost: 9.5, active: true },
  "prod-passata": { name: "Passata di pomodoro", category: "Conserve e salse", baseUnit: "l", allergens: [], supplierId: "sup-caseificio", unitCost: 2, active: true },
  "prod-sedano": { name: "Sedano", category: "Ortofrutta", baseUnit: "kg", allergens: ["sedano"], supplierId: "", unitCost: 3, active: true },
  "prod-mozzarella": { name: "Mozzarella fior di latte", category: "Latticini e formaggi", baseUnit: "kg", allergens: ["latte"], supplierId: "sup-caseificio", unitCost: 8, active: true },
};

export const SEED_RECIPES = {
  "rec-ragu": {
    name: "Ragù di carne", portions: 10,
    ingredients: [
      { productId: "prod-macinato", name: "Carne macinata", qty: 1, unit: "kg" },
      { productId: "prod-passata", name: "Passata di pomodoro", qty: 1.5, unit: "l" },
      { productId: "prod-sedano", name: "Sedano", qty: 100, unit: "g" },
    ],
    allergens: [], shelfLifeDays: 3, storage: "In frigorifero 0/+4 °C",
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
      const staff = { name: account.name, role: account.role, ...(account.demoMode ? { demoMode: true } : {}) };
      await withRetry(() => adminSet(`haccpStaff/${uid}`, staff));
    }
  }
  // L'emulatore è un ambiente di demo: la modalità demo può sbloccare le modifiche.
  await withRetry(() => adminSet("demo/progetto", { note: "Progetto di demo: la modalità demo è disponibile." }));

  for (const [id, zone] of Object.entries(SEED_ZONES)) {
    await withRetry(() => adminSet(`zones/${id}`, zone));
  }
  for (const [id, equipment] of Object.entries(SEED_EQUIPMENT)) {
    await withRetry(() => adminSet(`equipment/${id}`, equipment));
  }
  for (const [id, task] of Object.entries(SEED_CLEANING_TASKS)) {
    await withRetry(() => adminSet(`cleaningTasks/${id}`, task));
  }

  for (const [id, supplier] of Object.entries(SEED_SUPPLIERS)) {
    await withRetry(() => adminSet(`suppliers/${id}`, supplier));
  }
  for (const [id, lot] of Object.entries(SEED_LOTS)) {
    await withRetry(() => adminSet(`lots/${id}`, { ...lot, recordedAt: new Date(), createdAt: new Date() }));
  }
  for (const [id, product] of Object.entries(SEED_PRODUCTS)) {
    await withRetry(() => adminSet(`products/${id}`, product));
  }
  for (const [id, recipe] of Object.entries(SEED_RECIPES)) {
    await withRetry(() => adminSet(`recipes/${id}`, recipe));
  }

  console.log("[seed-emulator] Fatto:", uids);
  console.log("");
  console.log("Credenziali di accesso (emulatore locale — vedi npm run dev:local):");
  for (const account of Object.values(SEED_ACCOUNTS)) {
    if (!account.role || account.technical) continue; // account solo per test automatici, non per l'uso interattivo
    console.log(`  ${account.role.padEnd(9)} → ${account.email} / ${account.password}`);
  }
  console.log("");
  process.exit(0);
}

main().catch((err) => {
  console.error("[seed-emulator] Fallito:", err);
  process.exit(1);
});

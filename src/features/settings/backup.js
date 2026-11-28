// Backup completo in JSON (solo admin): tutte le collection del modulo in un
// unico file scaricabile. I dati vivono già in cloud su Firestore (con la
// cache locale offline); questo è il backup "in mano al titolare", da
// archiviare o consegnare al consulente HACCP.
import { collection, getDocs, doc, getDoc } from "firebase/firestore";
import { db } from "../../firebase/firebase-db";

export const BACKUP_COLLECTIONS = [
  "zones", "equipment", "temperatureLogs", "cleaningTasks", "cleaningLogs",
  "registerEntries", "suppliers", "lots", "recipes", "products",
];

function serialize(value) {
  if (value && typeof value.toDate === "function") return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(serialize);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, serialize(v)]));
  return value;
}

export async function buildBackup() {
  const out = { exportedAt: new Date().toISOString(), app: "haccp-control", collections: {} };
  for (const name of BACKUP_COLLECTIONS) {
    const snap = await getDocs(collection(db, name));
    out.collections[name] = snap.docs.map((d) => ({ id: d.id, ...serialize(d.data()) }));
  }
  const [modules, inventory] = await Promise.all([getDoc(doc(db, "settings", "modules")), getDoc(doc(db, "settings", "inventory"))]);
  out.settings = { modules: modules.exists() ? modules.data() : {}, inventory: inventory.exists() ? inventory.data() : {} };
  return out;
}

export function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

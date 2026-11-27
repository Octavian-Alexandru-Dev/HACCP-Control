// Logica pura degli articoli di magazzino (nessun import di Firebase):
// unità, conversioni, abbinamento per nome, formato euro. Riesportata da
// products.js e usata dal bot (bot/plugin.js).
import { normalize } from "./lotLogic.js";

// Unità base: le quantità delle ricette e (in futuro) le giacenze si
// esprimono in queste; il prezzo è "per unità base".
export const UNITS = [
  { id: "kg", label: "kg" },
  { id: "g", label: "g" },
  { id: "l", label: "l" },
  { id: "ml", label: "ml" },
  { id: "pz", label: "pz" },
];

// Conversione tra unità compatibili (g↔kg, ml↔l); null se incompatibili.
const TO_BASE = { g: ["kg", 0.001], kg: ["kg", 1], ml: ["l", 0.001], l: ["l", 1], pz: ["pz", 1] };
export function convertQty(qty, from, to) {
  if (qty == null || !from || !to) return null;
  const [fb, ff] = TO_BASE[from] || [];
  const [tb, tf] = TO_BASE[to] || [];
  if (!fb || fb !== tb) return null;
  return (qty * ff) / tf;
}

export const PRODUCT_CATEGORIES = [
  "Carni", "Pesce", "Latticini e formaggi", "Uova", "Ortofrutta", "Farine e pasta", "Conserve e salse",
  "Oli e grassi", "Spezie e aromi", "Bevande", "Altro",
];

// Abbina un nome scritto a mano a un articolo (stesso nome, senza
// maiuscole/accenti): serve nel periodo transitorio per collegare
// ingredienti e lotti inseriti come testo libero.
export function findProductByName(products, name) {
  const n = normalize(name);
  return products.find((p) => normalize(p.name) === n) || null;
}

export function formatEuro(n) {
  if (n == null || Number.isNaN(n)) return "—";
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(n);
}

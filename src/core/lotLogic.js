// Logica pura dei lotti (nessun import di Firebase): usata dall'app
// (lots.js la riesporta) e dal bot (bot/plugin.js), così le due strade
// calcolano scadenze, codici e lotti FEFO nello stesso identico modo.

export const LOT_STATUSES = [
  { id: "disponibile", label: "Disponibile" },
  { id: "esaurito", label: "Esaurito" },
  { id: "smaltito", label: "Smaltito" },
  { id: "ritirato", label: "Ritirato" },
];

// Codice lotto interno per le produzioni: P-AAAAMMGG-XXXX. Leggibile a
// colpo d'occhio sull'etichetta (data di produzione) e abbastanza casuale
// da non collidere tra due produzioni dello stesso giorno.
export function newProductionLotCode(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, "X");
  return `P-${y}${m}${d}-${rnd}`;
}

// Giorni mancanti alla scadenza (negativo = scaduto), a mezzanotte locale.
export function daysToExpiry(expiry, today = new Date()) {
  if (!expiry) return null;
  const [y, m, d] = String(expiry).split("-").map(Number);
  const exp = new Date(y, m - 1, d);
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((exp - t) / 86400000);
}

export const EXPIRY_WARNING_DAYS = 3;

// `warningDays`: preavviso, dal piano HACCP (limits.expiryWarningDays) se c'è.
export function expiryState(lot, today = new Date(), warningDays = EXPIRY_WARNING_DAYS) {
  if (lot.status !== "disponibile") return "chiuso";
  const days = daysToExpiry(lot.expiry, today);
  if (days === null) return "nd";
  if (days < 0) return "scaduto";
  if (days <= warningDays) return "in-scadenza";
  return "ok";
}

export function isoDateAfterDays(days, from = new Date()) {
  const d = new Date(from);
  d.setDate(d.getDate() + Number(days || 0));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

// Ricerca libera per codice lotto, prodotto o fornitore (case/accent
// insensitive): la tracciabilità deve rispondere in un secondo anche con
// centinaia di lotti, quindi il filtro è client-side sulla lista già in
// memoria, senza query aggiuntive.
export function normalize(text) {
  return String(text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

export function searchLots(lots, q, { suppliers = [] } = {}) {
  const needle = normalize(q);
  if (!needle) return lots;
  const supplierName = (id) => suppliers.find((s) => s.id === id)?.name || "";
  return lots.filter((l) =>
    normalize(l.code).includes(needle) ||
    normalize(l.product).includes(needle) ||
    normalize(supplierName(l.supplierId)).includes(needle)
  );
}

// Rintracciabilità a valle: lotti di produzione che hanno usato `lotId`.
export function lotsUsing(lots, lotId) {
  return lots.filter((l) => (l.ingredientLotIds || []).includes(lotId));
}

// Ritiro di un prodotto non conforme (manuale § 7.5: il lotto segnalato si
// rende invendibile e si registra l'anomalia). Oltre al lotto, vanno
// ritirate le produzioni ancora in magazzino che lo contengono, anche
// indirettamente (un sugo usato in una lasagna).
export function recallChain(lots, lotId) {
  const seen = new Set([lotId]);
  const queue = [lotId];
  while (queue.length) {
    const id = queue.shift();
    for (const l of lotsUsing(lots, id)) {
      if (!seen.has(l.id)) { seen.add(l.id); queue.push(l.id); }
    }
  }
  seen.delete(lotId);
  return lots.filter((l) => seen.has(l.id) && l.status === "disponibile");
}

// Valori della voce di non conformità che documenta il ritiro.
export function recallNonConformity(lot, downstream, reason) {
  const others = downstream.map((l) => `${l.product} (lotto ${l.code})`).join(", ");
  return {
    area: "Ritiro prodotto",
    description: `${lot.product}, lotto ${lot.code}: ${String(reason || "").trim()}`,
    action: `Lotto reso invendibile${others ? `; ritirati anche: ${others}` : ""}. Avvisare fornitore/produttore; se il rischio è rilevante avvisare l'ASP.`,
    status: "aperta",
  };
}

// Lotti candidati per un ingrediente di ricetta: stesso articolo di
// magazzino; in mancanza di collegamento, nome simile. Solo disponibili,
// il più vicino alla scadenza per primo (FEFO).
export function candidateLots(lots, ingredient, today = new Date()) {
  const n = normalize(ingredient.name);
  return lots
    .filter((l) => l.status === "disponibile" && (
      ingredient.productId
        ? l.productId === ingredient.productId || (!l.productId && normalize(l.product) === n)
        : normalize(l.product).includes(n) || n.includes(normalize(l.product))
    ))
    .sort((a, b) => (daysToExpiry(a.expiry, today) ?? 9999) - (daysToExpiry(b.expiry, today) ?? 9999));
}

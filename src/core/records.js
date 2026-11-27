// Forma dei documenti che finiscono nei registri, in un solo posto e senza
// Firebase. L'app (registerEntries.js, lots.js, productions.js,
// temperatureLogs.js, cleaningLogs.js) e il bot (bot/plugin.js) li
// costruiscono con queste funzioni: una voce registrata dall'assistente è
// identica a una registrata a mano, nei report, nei PDF e nella
// tracciabilità. Unica differenza voluta: `via: "assistente"` (e l'id della
// conversazione), che dice da dove è arrivata.
//
// Le funzioni NON mettono `recordedAt`/`createdAt`: li aggiunge chi scrive
// (Timestamp + serverTimestamp nell'app, data + ora del server nel bot).
import { newProductionLotCode, isoDateAfterDays } from "./lotLogic.js";

const viaFields = (via, conversationId) => (via ? { via, conversationId: conversationId || null } : {});

export function isOutOfRange(value, equipment) {
  return value < equipment.tMin || value > equipment.tMax;
}

// Fascia della giornata suggerita per una lettura, dall'ora locale.
export function slotForTime(date = new Date()) {
  const hour = date.getHours();
  if (hour < 11) return "apertura";
  if (hour < 17) return "meta-giornata";
  return "chiusura";
}

export function buildRegisterEntry({
  registerType, values, reasons, correctiveNote = "", userId, userName, lotId = null, controlId = null, via = null, conversationId = null,
}) {
  const nonConforming = reasons.length > 0;
  return {
    registerType,
    values,
    nonConforming,
    reasons,
    correctiveNote: nonConforming ? String(correctiveNote || "").trim() : null,
    lotId,
    controlId,
    source: "manual",
    userId,
    userName,
    ...viaFields(via, conversationId),
  };
}

export function buildLot(lot) {
  return { status: "disponibile", ingredientLotIds: [], ...lot };
}

export function buildTemperatureLog({
  equipmentId, zoneId, value, slot, outOfRange, correctiveNote = "", userId, userName, via = null, conversationId = null,
}) {
  return {
    equipmentId,
    zoneId,
    value,
    slot,
    source: "manual",
    outOfRange,
    correctiveNote: outOfRange ? String(correctiveNote || "").trim() : null,
    userId,
    userName,
    ...viaFields(via, conversationId),
  };
}

export function buildCleaningLog({ taskId, taskName, zoneId, userId, userName, via = null, conversationId = null }) {
  return { taskId, taskName, zoneId, userId, userName, ...viaFields(via, conversationId) };
}

// Produzione da ricetta: il lotto del prodotto finito (con gli ingredienti
// e i loro lotti), la voce del registro "produzione" che lo richiama e i
// dati dell'etichetta. `lotId` lo sceglie chi scrive (serve alla voce).
// ingredientLots: [{ ingredient: {productId, name, qty, unit}, lot }], con
// `qty` già riportata alla quantità effettivamente prodotta.
export function buildProduction({
  recipe, quantity, portions = null, ingredientLots, allergens, cost = null, userId, userName, lotId,
  now = new Date(), code = newProductionLotCode(now), via = null, conversationId = null,
}) {
  const expiry = recipe.shelfLifeDays ? isoDateAfterDays(recipe.shelfLifeDays, now) : null;
  const ingredients = ingredientLots.map(({ ingredient, lot }) => ({
    name: ingredient.name, productId: ingredient.productId || lot?.productId || null,
    qty: ingredient.qty ?? null, unit: ingredient.unit || null,
    lotId: lot?.id || null, lotCode: lot?.code || null,
  }));
  const lot = buildLot({
    origin: "produzione", code, product: recipe.name, recipeId: recipe.id, expiry, quantity: quantity || "",
    ingredientLotIds: ingredients.map((i) => i.lotId).filter(Boolean), ingredients,
    allergens: allergens || [], storage: recipe.storage || "", portions, cost, userId, userName,
    ...viaFields(via, conversationId),
  });
  const entry = {
    registerType: "produzione",
    values: { product: recipe.name, recipeId: recipe.id, quantity: quantity || "", portions, lot: code, expiry, ingredients, cost },
    reasons: [],
    correctiveNote: "",
    lotId,
    userId,
    userName,
    via,
    conversationId,
  };
  const label = {
    code, expiry, product: recipe.name, quantity, ingredients, allergens: allergens || [], storage: recipe.storage || "",
    producedAt: now.toISOString(), userName,
  };
  return { lot, entry, label };
}

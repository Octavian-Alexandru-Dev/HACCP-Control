// Produzioni: preparare un semilavorato/prodotto finito da una ricetta.
//
// Una produzione fa tre cose in un colpo solo:
//  1. registra la voce nel registro "produzione" (registerEntries), con
//     ricetta, quantità e lotti degli ingredienti usati;
//  2. crea il lotto del prodotto finito in magazzino (lots.js,
//     origin "produzione"), con scadenza = oggi + durata della ricetta e
//     il collegamento ai lotti degli ingredienti (rintracciabilità);
//  3. restituisce subito i dati per stampare l'etichetta (Label.jsx),
//     senza attendere il server (funziona anche offline); `saved` serve
//     solo a segnalare un errore di scrittura.
import { recordRegisterEntry } from "./registerEntries";
import { createLot, newProductionLotCode, isoDateAfterDays } from "./lots";

export function recordProduction({ recipe, quantity, ingredientLots, userId, userName }) {
  const code = newProductionLotCode();
  const expiry = recipe.shelfLifeDays ? isoDateAfterDays(recipe.shelfLifeDays) : null;
  const ingredients = ingredientLots.map(({ ingredient, lot }) => ({
    name: ingredient, lotId: lot?.id || null, lotCode: lot?.code || null,
  }));

  const lot = createLot({
    origin: "produzione", code, product: recipe.name, recipeId: recipe.id, expiry, quantity: quantity || "",
    ingredientLotIds: ingredients.map((i) => i.lotId).filter(Boolean), ingredients,
    allergens: recipe.allergens || [], storage: recipe.storage || "", userId, userName,
  });

  const entry = recordRegisterEntry({
    registerType: "produzione",
    values: { product: recipe.name, recipeId: recipe.id, quantity: quantity || "", lot: code, expiry, ingredients },
    reasons: [],
    correctiveNote: "",
    lotId: lot.id,
    userId,
    userName,
  });

  const label = {
    code, expiry, product: recipe.name, quantity, ingredients, allergens: recipe.allergens || [], storage: recipe.storage || "",
    producedAt: new Date().toISOString(), userName,
  };
  return { label, saved: Promise.all([lot.saved, entry.saved]) };
}

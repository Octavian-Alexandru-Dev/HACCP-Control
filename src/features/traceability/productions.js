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
// La forma dei documenti è in core/records.js (buildProduction), condivisa
// con il bot: una produzione registrata dall'assistente è identica.
import { recordRegisterEntry } from "../registers/registerEntries";
import { createLot, newLotId } from "./lots";
import { buildProduction } from "../../core/records.js";

// ingredientLots: [{ ingredient: {productId, name, qty, unit}, lot }], con
// `qty` già riportata alla quantità effettivamente prodotta. `allergens`:
// quelli calcolati dalla ricetta e dagli articoli (recipeAllergens).
export function recordProduction(args) {
  const lotId = newLotId();
  const { lot, entry, label } = buildProduction({ ...args, lotId });
  const lotWrite = createLot(lot, lotId);
  const entryWrite = recordRegisterEntry(entry);
  return { label, saved: Promise.all([lotWrite.saved, entryWrite.saved]) };
}

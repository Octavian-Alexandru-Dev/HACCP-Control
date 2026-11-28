// Etichette di prodotto/lotto: i dati vengono passati alla scheda di stampa
// (Label.jsx, "/?print=label") tramite sessionStorage, stesso meccanismo del
// report PDF — nessuna libreria di stampa, funziona con qualunque stampante
// (anche etichettatrici che il sistema vede come stampanti normali).
export const LABEL_STORAGE_KEY = "hc-label-payload";

export function openLabel(label) {
  sessionStorage.setItem(LABEL_STORAGE_KEY, JSON.stringify(label));
  window.open("/?print=label", "_blank");
}

export function labelFromLot(lot) {
  return {
    code: lot.code, product: lot.product, expiry: lot.expiry, quantity: lot.quantity, ingredients: lot.ingredients || [],
    allergens: lot.allergens || [], storage: lot.storage || "",
    producedAt: (lot.recordedAt || lot.createdAt)?.toDate ? (lot.recordedAt || lot.createdAt).toDate().toISOString() : new Date().toISOString(),
    userName: lot.userName || "",
  };
}

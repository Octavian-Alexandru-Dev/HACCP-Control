// Aspetto scelto (tema + chiaro/scuro), personale per ogni utente: salvato
// nel suo haccpStaff/{uid}.appearance e ricordato dal dispositivo (localStorage),
// così si applica subito all'apertura, anche prima dell'accesso e offline.
// Le preferenze di uno non cambiano l'app degli altri. Niente Firebase qui
// (lo importa GlobalStyle, anche nelle schede di stampa): il salvataggio
// sull'utente è saveAppearance in staffProfile.js.
import { useSyncExternalStore } from "react";
import { normalizeAppearance, DEFAULT_APPEARANCE } from "./themes";

const STORAGE_KEY = "hc-appearance";
const listeners = new Set();

function readStored() {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    return raw ? normalizeAppearance(JSON.parse(raw)) : DEFAULT_APPEARANCE;
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

let current = readStored();

export function getAppearance() {
  return current;
}

// Applica un aspetto su questo dispositivo (senza salvarlo sull'utente).
export function applyAppearance(value) {
  const next = normalizeAppearance(value);
  if (next.theme === current.theme && next.mode === current.mode) return;
  current = next;
  try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* storage non disponibile */ }
  listeners.forEach((l) => l());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAppearance() {
  return useSyncExternalStore(subscribe, getAppearance, getAppearance);
}

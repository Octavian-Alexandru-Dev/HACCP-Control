// Logo del locale: mostrato nell'app (barra laterale, accesso, Home) e
// nell'intestazione del report PDF. Si salva direttamente in Firestore
// (settings/branding.logo, PNG in data URL già ridimensionato da
// imageTools.js): niente servizi esterni, e il report lo trova anche
// offline. Finché l'admin non ne carica uno vale quello predefinito in
// public/logo.jpg.
//
// L'ultimo logo visto si ricorda nel browser (localStorage) per mostrarlo
// anche nella schermata di accesso, prima del login, quando Firestore non
// è ancora leggibile.
import { doc, onSnapshot, setDoc, serverTimestamp } from "firebase/firestore";
import { useEffect, useState } from "react";
import { db } from "../firebase/firebase-db";

export const DEFAULT_LOGO = "/logo.jpg";
const CACHE_KEY = "hc.logo";

export function brandingDocRef() {
  return doc(db, "settings", "branding");
}

export function subscribeBranding(onChange, onError) {
  return onSnapshot(brandingDocRef(), (snap) => onChange(snap.exists() ? snap.data() : {}), onError);
}

export function saveLogo(logo, { userName }) {
  return setDoc(brandingDocRef(), { logo, updatedBy: userName || null, updatedAt: serverTimestamp() }, { merge: true });
}

export function resetLogo({ userName }) {
  return setDoc(brandingDocRef(), { logo: null, updatedBy: userName || null, updatedAt: serverTimestamp() }, { merge: true });
}

export function cachedLogo() {
  try { return localStorage.getItem(CACHE_KEY) || DEFAULT_LOGO; } catch { return DEFAULT_LOGO; }
}

// enabled: solo da autenticati (le regole non permettono di leggere prima).
export function useLogo(enabled = true) {
  const [logo, setLogo] = useState(cachedLogo);
  useEffect(() => {
    if (!enabled) return undefined;
    return subscribeBranding((b) => {
      const next = b.logo || DEFAULT_LOGO;
      setLogo(next);
      try { if (b.logo) localStorage.setItem(CACHE_KEY, b.logo); else localStorage.removeItem(CACHE_KEY); } catch { /* storage non disponibile */ }
    }, (err) => console.error("[logo] Errore lettura:", err));
  }, [enabled]);
  return logo;
}

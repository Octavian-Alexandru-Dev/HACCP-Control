// Stato di sincronizzazione delle registrazioni: quante scritture sono
// state salvate sul dispositivo ma non ancora confermate dal server, e se
// il dispositivo è online.
//
// Firestore ha già una cache persistente (IndexedDB, firebase-db.js): una
// registrazione fatta senza rete viene salvata in locale, compare subito in
// app e parte da sola al ritorno della connessione, anche dopo aver chiuso
// e riaperto l'app. Qui si tiene solo il conto, per dirlo all'operatore
// (SyncBanner.jsx) invece di lasciarlo nel dubbio.
import { useEffect, useState } from "react";
import { waitForPendingWrites } from "firebase/firestore";
import { db } from "../firebase/firebase-db";

let pending = 0;
let restoredPending = false;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());

// Avvolge la promessa di una scrittura (setDoc/updateDoc), che si risolve
// solo quando il server la conferma.
export function trackWrite(promise) {
  pending += 1;
  emit();
  promise.then(
    () => { pending -= 1; emit(); },
    () => { pending -= 1; emit(); },
  );
  return promise;
}

// Scritture rimaste in coda da una sessione precedente (app chiusa offline):
// finché il server non le conferma, lo stato resta "da sincronizzare".
let startupChecked = false;
function checkStartupPending() {
  if (startupChecked) return;
  startupChecked = true;
  let settled = false;
  const p = waitForPendingWrites(db).finally(() => { settled = true; restoredPending = false; emit(); });
  // Se si risolve subito non c'era nulla in coda: nessun avviso.
  setTimeout(() => { if (!settled) { restoredPending = true; emit(); } }, 300);
  return p;
}

export function useSyncStatus() {
  const [, force] = useState(0);
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  useEffect(() => {
    checkStartupPending();
    const fn = () => force((n) => n + 1);
    listeners.add(fn);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      listeners.delete(fn);
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return { online, pending, hasPending: pending > 0 || restoredPending };
}

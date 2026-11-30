// Modalità installazione: i dati demo anche nel progetto di produzione,
// solo mentre si configura il locale per il cliente.
//
// La accende il documento demo/installazione, che l'app NON può creare
// (regole: scrittura negata): si crea a mano dalla console Firebase, come
// passo deliberato. Finché esiste:
//  - le regole trattano il progetto come uno di demo (isDemoProject): un
//    admin in modalità demo può modificare e cancellare tutte le voci dei
//    registri, anche quelle vere;
//  - l'app mostra all'admin il generatore di dati demo (Impostazioni →
//    Dati demo), come nell'ambiente di demo. Niente banner (tolto su
//    richiesta del titolare): lo stato si vede in Impostazioni → Dati demo.
// La spegne l'admin dall'app con "Termina installazione": rimuove le sole
// voci generate (source "demo"; anagrafica, piano, account, impostazioni e
// registrazioni fatte a mano restano) e poi cancella il documento (le regole lasciano solo questo:
// spegnerla sì, accenderla no). Da lì i registri tornano protetti.
import { useEffect, useState } from "react";
import { doc, onSnapshot, deleteDoc } from "firebase/firestore";
import { db } from "../firebase/firebase-db";
import { DEMO_TOOLS } from "./env";
import { saveDemoMode } from "../staff/staffProfile";

const installDoc = () => doc(db, "demo", "installazione");

// true se la modalità installazione è attiva; false se no o se non si può
// leggere (utente senza ruolo). `enabled`: solo con una sessione pronta.
export function useInstallMode(enabled) {
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (!enabled) { setActive(false); return undefined; }
    return onSnapshot(installDoc(), (snap) => setActive(snap.exists()), (err) => {
      console.error("[installazione] Lettura non riuscita:", err);
      setActive(false);
    });
  }, [enabled]);
  return active;
}

// Strumenti dei dati demo disponibili: ambiente di demo (build) oppure
// modalità installazione attiva.
export function useDemoTools(enabled) {
  const install = useInstallMode(enabled && !DEMO_TOOLS);
  return DEMO_TOOLS || install;
}

// Termina l'installazione: dati demo rimossi, poi il documento. La
// rimozione chiede la modalità demo dell'admin: la accende per il tempo
// necessario e la rispegne. Restituisce quante voci demo ha rimosso.
export async function endInstallMode(uid) {
  const { deleteAllDemoData } = await import("../features/demo/demoData.js");
  await saveDemoMode(uid, true);
  try {
    const { deleted } = await deleteAllDemoData();
    await deleteDoc(installDoc());
    return deleted;
  } finally {
    await saveDemoMode(uid, false).catch((err) => console.error("[installazione] Modalità demo non spenta:", err));
  }
}

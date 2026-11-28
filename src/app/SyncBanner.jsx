// Avviso di connessione e sincronizzazione, sempre visibile in basso
// quando serve: offline (si può continuare a registrare), invio in corso,
// e una conferma breve quando tutto è stato inviato. Testo sempre esplicito,
// mai solo un'icona colorata.
import React, { useEffect, useRef, useState } from "react";
import { CloudOff, RefreshCw, CheckCircle2 } from "lucide-react";
import { useSyncStatus } from "./syncStatus";
import { STATUS, TYPE } from "../ui/shared";

export default function SyncBanner() {
  const { online, pending, hasPending } = useSyncStatus();
  const [justSynced, setJustSynced] = useState(false);
  const hadPending = useRef(false);

  useEffect(() => {
    if (hasPending) { hadPending.current = true; return undefined; }
    if (hadPending.current && online) {
      hadPending.current = false;
      setJustSynced(true);
      const t = setTimeout(() => setJustSynced(false), 4000);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [hasPending, online]);

  let view = null;
  if (!online) {
    view = {
      color: STATUS.waiting, icon: CloudOff,
      text: hasPending
        ? `Offline · ${pending || "alcune"} ${pending === 1 ? "registrazione salvata" : "registrazioni salvate"} sul dispositivo, verranno inviate al ritorno della connessione`
        : "Offline · puoi continuare a registrare: i dati verranno inviati al ritorno della connessione",
    };
  } else if (hasPending) {
    view = { color: STATUS.info, icon: RefreshCw, text: "Sincronizzazione in corso…" };
  } else if (justSynced) {
    view = { color: STATUS.ok, icon: CheckCircle2, text: "Tutte le registrazioni sono sincronizzate" };
  }
  if (!view) return null;

  return (
    <div role="status" aria-live="polite" data-testid="sync-banner" className="hc-no-print" style={{
      position: "fixed", left: "50%", bottom: 16, transform: "translateX(-50%)", zIndex: 50,
      maxWidth: "calc(100vw - 32px)", display: "flex", alignItems: "center", gap: 8, padding: "10px 16px",
      borderRadius: 12, background: view.color, color: "#fff", fontSize: TYPE.small, fontWeight: 600,
      boxShadow: "0 6px 20px rgba(0,0,0,0.18)",
    }}>
      <view.icon size={16} style={{ flexShrink: 0 }} /> {view.text}
    </div>
  );
}

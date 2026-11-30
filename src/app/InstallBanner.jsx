// Banner fisso della modalità installazione (installMode.js), su ogni
// schermata e per tutto il personale: finché è attiva le voci dei registri
// si possono modificare e cancellare, quindi non deve passare inosservata.
// L'admin la termina da Impostazioni → Dati demo.
import React from "react";
import { Wrench } from "lucide-react";
import { STATUS, TYPE, SPACE } from "../ui/shared";

export default function InstallBanner({ canAdmin, onOpen }) {
  return (
    <section role="region" aria-label="Modalità installazione" className="hc-no-print" style={{
      position: "sticky", top: 0, zIndex: 20, background: STATUS.danger, color: "#ffffff",
      padding: `${SPACE.sm}px ${SPACE.lg}px`, display: "flex", alignItems: "center", gap: SPACE.md, flexWrap: "wrap",
    }}>
      <Wrench size={18} aria-hidden style={{ flexShrink: 0 }} />
      <div style={{ flex: "1 1 240px", fontSize: TYPE.small, lineHeight: 1.4 }}>
        <strong>Modalità installazione attiva.</strong> Le voci dei registri si possono modificare e cancellare e ci possono essere dati demo.
        {canAdmin ? " Terminala prima di usare l'app per i controlli veri." : " L'amministratore la termina prima di iniziare i controlli veri."}
      </div>
      {canAdmin && (
        <button type="button" className="hc-btn" onClick={onOpen} style={{
          minHeight: 44, padding: "0 14px", borderRadius: 10, border: "1.5px solid #ffffff", background: "transparent",
          color: "#ffffff", fontWeight: 600, fontSize: TYPE.small, cursor: "pointer",
        }}>Termina installazione</button>
      )}
    </section>
  );
}

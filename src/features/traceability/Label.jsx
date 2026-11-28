// Etichetta di prodotto/lotto, aperta in una scheda separata
// ("/?print=label") da Produzioni o dal dettaglio di un lotto. Formato
// 100×70 mm (comune nelle etichettatrici termiche), stampabile anche su
// A4: il browser la ridimensiona. Gli allergeni sono in grassetto
// maiuscolo come richiesto dal Reg. UE 1169/2011.
import React, { useState, useEffect } from "react";
import { LABEL_STORAGE_KEY } from "./labels";
import { ALLERGENS } from "../catalog/recipes";
import { displayValue } from "../../core/registers";

export default function Label() {
  const [label] = useState(() => {
    try {
      const raw = sessionStorage.getItem(LABEL_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  useEffect(() => { document.title = label ? `Etichetta ${label.code}` : "Etichetta"; }, [label]);

  if (!label) {
    return <div style={{ padding: 24, fontFamily: "sans-serif" }}>Nessuna etichetta da stampare. Aprila da Produzioni o dal dettaglio di un lotto.</div>;
  }
  const produced = new Date(label.producedAt);
  const allergenLabels = (label.allergens || []).map((a) => ALLERGENS.find((x) => x.id === a)?.label || a);

  return (
    <>
      <style>{`
        body { margin: 0; background: #eee; font-family: 'Roboto', system-ui, sans-serif; color: #111; }
        .lb-toolbar { display: flex; justify-content: space-between; align-items: center; padding: 10px 16px; background: #1A1A1A; color: #fff; font-size: 13px; }
        .lb-toolbar button { min-height: 40px; padding: 0 16px; border: none; border-radius: 8px; background: #fff; color: #1A1A1A; font-weight: 600; cursor: pointer; margin-left: 8px; }
        .lb { width: 100mm; min-height: 70mm; margin: 24px auto; background: #fff; padding: 5mm; box-sizing: border-box; border: 1px dashed #999; }
        .lb-name { font-size: 18px; font-weight: 800; line-height: 1.1; }
        .lb-lot { font-family: ui-monospace, Menlo, monospace; font-size: 15px; font-weight: 700; margin: 2mm 0; padding: 1mm 2mm; border: 1.5px solid #111; display: inline-block; }
        .lb-row { font-size: 11px; margin-top: 1.2mm; }
        .lb-exp { font-size: 14px; font-weight: 800; margin-top: 2mm; }
        .lb-all { font-size: 11px; margin-top: 2mm; text-transform: uppercase; font-weight: 800; }
        @media print {
          body { background: #fff; }
          .lb-toolbar { display: none; }
          .lb { margin: 0; border: none; }
          @page { size: 100mm 70mm; margin: 0; }
        }
      `}</style>
      <div className="lb-toolbar">
        <span>Anteprima etichetta</span>
        <div>
          <button onClick={() => window.print()}>Stampa</button>
          <button onClick={() => window.close()}>Chiudi</button>
        </div>
      </div>
      <div className="lb" data-testid="label">
        <div className="lb-name">{label.product}</div>
        <div className="lb-lot">LOTTO {label.code}</div>
        <div className="lb-row">Prodotto il {produced.toLocaleDateString("it-IT")} alle {produced.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}{label.userName ? ` · ${label.userName}` : ""}</div>
        {label.quantity && <div className="lb-row">Quantità: {label.quantity}</div>}
        {label.ingredients?.length > 0 && (
          <div className="lb-row">Ingredienti: {label.ingredients.map((i) => i.name).join(", ")}</div>
        )}
        {allergenLabels.length > 0 && <div className="lb-all">Allergeni: {allergenLabels.join(", ")}</div>}
        {label.storage && <div className="lb-row">Conservazione: {label.storage}</div>}
        <div className="lb-exp">Da consumare entro: {label.expiry ? displayValue({ type: "date" }, label.expiry) : "—"}</div>
      </div>
    </>
  );
}

// Lo scontrino com'esce dalla stampante della cassa: 42 colonne, solo
// nero su carta bianca (come le schede di stampa, colori fissi). Le righe
// arrivano già impaginate da core/statusReport.js (buildStatusReceipt).
import React, { useEffect, useRef } from "react";
import { drawCow, COW_DOTS, COW_LABELS } from "../../ui/receiptCow.js";
import { RECEIPT_COLUMNS } from "../../core/statusReport.js";

const PAPER = "#ffffff";
const INK = "#111111";
const MONO = "ui-monospace, 'SF Mono', Menlo, Consolas, 'Roboto Mono', monospace";
const PRINT_DOTS = 512; // punti stampabili su 42 colonne

function Cow({ mood }) {
  const ref = useRef(null);
  useEffect(() => {
    const host = ref.current;
    if (!host) return undefined;
    const canvas = drawCow(mood);
    canvas.style.width = "100%";
    canvas.style.height = "auto";
    canvas.style.imageRendering = "pixelated";
    canvas.style.display = "block";
    host.replaceChildren(canvas);
    return () => host.replaceChildren();
  }, [mood]);
  return (
    <div ref={ref} role="img" aria-label={COW_LABELS[mood]} data-testid="receipt-cow" data-mood={mood}
      style={{ width: `${(COW_DOTS / PRINT_DOTS) * RECEIPT_COLUMNS}ch`, maxWidth: "100%", margin: "8px auto 6px" }} />
  );
}

export default function ReceiptPaper({ lines }) {
  return (
    <div data-testid="receipt-paper" style={{
      background: PAPER, color: INK, fontFamily: MONO, fontSize: 12, lineHeight: 1.45,
      width: `calc(${RECEIPT_COLUMNS}ch + 28px)`, maxWidth: "100%", margin: "0 auto", padding: "22px 14px 30px",
      boxShadow: "0 1px 2px rgba(0,0,0,.12), 0 8px 24px rgba(0,0,0,.12)", borderRadius: 2, overflowX: "auto",
    }}>
      {lines.map((l, i) => {
        if (l.cow) return <Cow key={i} mood={l.cow} />;
        if (l.double) return <div key={i} data-testid="receipt-title" style={{ fontSize: 24, lineHeight: 1.2, fontWeight: 700, textAlign: "center", whiteSpace: "pre", margin: "4px 0" }}>{l.text}</div>;
        if (!l.text) return <div key={i} style={{ height: "0.7em" }} />;
        return (
          <div key={i} data-testid="receipt-line" style={{
            whiteSpace: "pre", fontWeight: l.bold || l.inverse ? 700 : 400,
            background: l.inverse ? INK : "transparent", color: l.inverse ? PAPER : INK,
          }}>{l.text}</div>
        );
      })}
    </div>
  );
}

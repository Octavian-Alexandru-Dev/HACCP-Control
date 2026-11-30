// Allegato stampabile del piano HACCP aggiornato dall'anagrafica
// (core/planExport.js): dati del locale, zone, apparecchi con i limiti di
// temperatura, pulizie, fornitori, controlli e l'elenco delle modifiche
// rispetto al piano importato. Per la revisione del manuale con il
// consulente: lo firma il titolare. Aperto in una scheda separata da
// PlanImport.jsx (sessionStorage, come il report), su bianco.
import React, { useEffect, useState } from "react";
import { PrintStyle } from "../report/PrintReport.jsx";

export const PLAN_PRINT_KEY = "hc-plan-payload";

const FREQ = { giornaliera: "Giornaliera", settimanale: "Settimanale", mensile: "Mensile", annuale: "Annuale", "al-bisogno": "Al bisogno" };

function Table({ title, head, rows, empty = "Nessuna voce." }) {
  return (
    <section className="hc-print-section">
      <h2>{title}</h2>
      {rows.length === 0 ? <p className="hc-print-empty">{empty}</p> : (
        <table>
          <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
        </table>
      )}
    </section>
  );
}

export default function PrintPlan() {
  const [payload] = useState(() => {
    try {
      const raw = sessionStorage.getItem(PLAN_PRINT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  useEffect(() => { document.title = "Piano HACCP aggiornato"; }, []);

  if (!payload) {
    return <div style={{ padding: 24, textAlign: "center" }}>Nessun piano da mostrare. Apri questa pagina da Impostazioni → Piano HACCP → Esporta piano aggiornato.</div>;
  }
  const { plan, changeLines, generatedAt, generatedByName } = payload;
  const zone = (id) => plan.zones.find((z) => z.id === id)?.name || id;
  const eq = (id) => (plan.equipment || []).find((e) => e.id === id)?.name || id;
  const est = plan.establishment;

  return (
    <>
      <PrintStyle />
      <div className="hc-print-toolbar no-print">
        <span>Anteprima di stampa: premi "Stampa" e scegli "Salva come PDF"</span>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => window.print()}>Stampa</button>
          <button onClick={() => window.close()}>Chiudi</button>
        </div>
      </div>
      <div className="hc-print-page" data-testid="plan-print">
        <header className="hc-print-header">
          <div className="hc-print-title">Piano HACCP aggiornato — {est.name}</div>
          <div className="hc-print-meta">
            {[est.activityType, est.address, est.manualVersion && `Manuale ${est.manualVersion}`, est.manualDate && `del ${est.manualDate}`].filter(Boolean).join(" · ")}
          </div>
          <div className="hc-print-meta">
            Allegato generato dall'anagrafica dell'app il {new Date(generatedAt).toLocaleDateString("it-IT")}{generatedByName ? ` da ${generatedByName}` : ""}. Da verificare e firmare dal responsabile HACCP.
          </div>
        </header>

        <Table title="Modifiche rispetto al piano importato" head={["Modifica"]} rows={changeLines.map((l) => [l])} empty="Nessuna modifica rispetto al piano importato." />
        <Table title="Zone" head={["Zona"]} rows={plan.zones.map((z) => [z.name])} />
        <Table title="Apparecchi e limiti di temperatura" head={["Apparecchio", "Zona", "Tipo", "Min °C", "Max °C"]}
          rows={(plan.equipment || []).map((e) => [e.name, zone(e.zoneId), e.kind || "—", e.tMin, e.tMax])} />
        <Table title="Piano di pulizia" head={["Mansione", "Zona", "Frequenza", "Prodotto", "Tempo di contatto", "DPI"]}
          rows={(plan.cleaningTasks || []).map((t) => [t.name, zone(t.zoneId), FREQ[t.frequency] || t.frequency, t.product || "—", t.dwellTime || "—", t.ppe || "—"])} />
        <Table title="Fornitori" head={["Fornitore", "P. IVA", "Prodotti"]} rows={(plan.suppliers || []).map((s) => [s.name, s.vat || "—", s.products || "—"])} />
        <Table title="Controlli" head={["Controllo", "Registro", "Frequenza", "Apparecchi"]}
          rows={plan.controls.map((c) => [c.title, c.register, FREQ[c.frequency?.type] || c.frequency?.type, (c.equipmentIds || []).map(eq).join(", ") || "—"])} />

        <div className="hc-print-signature">
          <div>Data ____________________</div>
          <div>Firma del responsabile HACCP ____________________________</div>
        </div>
      </div>
    </>
  );
}

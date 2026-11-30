// Piano HACCP in lettura, per tutto il personale (e da mostrare a un
// ispettore): dati del manuale, punti critici di controllo, calendario dei
// controlli, limiti critici in uso, registri aggiuntivi e documenti con
// scadenza. L'importazione e l'aggiornamento stanno in Impostazioni (admin).
import React from "react";
import { BookText, Upload, ShieldAlert, CalendarDays, Gauge, FileText, ClipboardList } from "lucide-react";
import { TopBar, EmptyState, PrimaryButton, StatusPill, STATUS, TYPE, SPACE, formatDateTime } from "../../ui/shared";
import { allRegisters, displayValue, DEFAULT_LIMITS } from "../../core/registers";
import { planLimits } from "./plan";
import { daysToExpiry } from "../traceability/lots";

const LIMIT_LABELS = {
  cookingCoreMin: ["Cottura: minimo al cuore", "°C"],
  chillPositiveEndMax: ["Abbattimento positivo: temperatura finale massima", "°C"],
  chillPositiveMinutesMax: ["Abbattimento positivo: durata massima", "min"],
  chillNegativeEndMax: ["Abbattimento negativo: temperatura finale massima", "°C"],
  chillNegativeMinutesMax: ["Abbattimento negativo: durata massima", "min"],
  thawFridgeMax: ["Decongelamento in frigo: massimo", "°C"],
  fryingPolarMax: ["Olio di frittura: composti polari massimi", "%"],
  expiryWarningDays: ["Preavviso scadenza lotti", "giorni"],
};

const MOMENT_LABELS = { apertura: "apertura", servizio: "durante il servizio", pomeriggio: "pomeriggio", chiusura: "chiusura" };

export function frequencyText(f) {
  if (!f) return "—";
  switch (f.type) {
    case "giornaliera": {
      const moments = f.moments?.length ? ` (${f.moments.map((m) => MOMENT_LABELS[m]).join(", ")})` : "";
      const days = f.weekdays?.length ? ` · ${f.weekdays.join(", ")}` : "";
      return `Ogni giorno${moments}${days}`;
    }
    case "settimanale": return `Ogni settimana${f.weekdays?.length ? ` (${f.weekdays.join(", ")})` : ""}`;
    case "mensile": return `Ogni mese${f.dayOfMonth ? ` (giorno ${f.dayOfMonth})` : ""}`;
    case "annuale": return `Ogni anno${f.month ? ` (mese ${f.month})` : ""}`;
    case "al-bisogno": return "A ogni evento";
    default: return f.type;
  }
}

function Section({ icon: Icon, title, children }) {
  return (
    <section className="hc-card" style={{ padding: SPACE.lg, marginBottom: SPACE.lg }}>
      <h2 style={{ margin: `0 0 ${SPACE.md}px`, fontSize: TYPE.lead, fontWeight: 700, display: "flex", alignItems: "center", gap: SPACE.sm }}>
        <Icon size={17} color="var(--accent)" /> {title}
      </h2>
      {children}
    </section>
  );
}

const th = { textAlign: "left", fontSize: TYPE.tiny, letterSpacing: 0.5, textTransform: "uppercase", color: "var(--ink-soft)", padding: "6px 8px", borderBottom: "1.5px solid var(--line)" };
const td = { fontSize: TYPE.small, padding: "8px", borderBottom: "1px solid var(--line)", verticalAlign: "top" };

function Table({ head, rows, label }) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table aria-label={label} style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr>{head.map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} style={td}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export default function PlanView({ planDoc, canAdmin, go, onBack }) {
  if (planDoc === undefined) return null;
  const plan = planDoc?.plan;
  // Importare (o aggiornare) il manuale si fa da Impostazioni: qui solo un
  // collegamento finché il piano non c'è.
  const importButton = canAdmin && !plan && (
    <PrimaryButton onClick={() => go("impostazioni", { scheda: "piano" })}><Upload size={15} /> Importa il manuale HACCP</PrimaryButton>
  );

  if (!plan) {
    return (
      <div className="hc-root">
        <TopBar title="Piano HACCP" onBack={onBack} />
        <div style={{ maxWidth: 760, margin: "0 auto", padding: SPACE.lg, textAlign: "center" }}>
          <EmptyState icon={BookText} title="Nessun manuale importato" message="La dashboard usa i controlli di base: temperature in apertura e chiusura e il piano di pulizia." />
          {importButton}
        </div>
      </div>
    );
  }

  const limits = planLimits(planDoc);
  const registers = allRegisters(plan.customRegisters || []);
  const regLabel = (id) => (id === "temperature" ? "Temperature" : id === "pulizie" ? "Pulizie" : registers.find((r) => r.id === id)?.label || id);
  const ccpById = Object.fromEntries((plan.ccp || []).map((c) => [c.id, c]));
  const est = plan.establishment;

  return (
    <div className="hc-root">
      <TopBar title="Piano HACCP" onBack={onBack} />
      <div style={{ maxWidth: 960, margin: "0 auto", padding: SPACE.lg }}>
        <Section icon={BookText} title={est.name}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "6px 16px", fontSize: TYPE.small }}>
            {[["Attività", est.activityType], ["Indirizzo", est.address], ["Responsabile", est.haccpManager], ["Consulente", est.consultant],
              ["Revisione", est.manualVersion], ["Data del manuale", est.manualDate && displayValue({ type: "date" }, est.manualDate)]]
              .filter(([, v]) => v).map(([k, v]) => <span key={k}><span style={{ color: "var(--ink-soft)" }}>{k}:</span> {v}</span>)}
          </div>
          <div style={{ fontSize: TYPE.tiny, color: "var(--ink-soft)", marginTop: SPACE.md }}>
            Importato {formatDateTime(planDoc.importedAt)}{planDoc.importedBy ? ` da ${planDoc.importedBy}` : ""}{planDoc.fileName ? ` · ${planDoc.fileName}` : ""}
          </div>
          {importButton && <div style={{ marginTop: SPACE.md }}>{importButton}</div>}
        </Section>

        {(plan.ccp || []).length > 0 && (
          <Section icon={ShieldAlert} title="Punti critici di controllo (CCP)">
            <Table label="CCP" head={["CCP", "Fase", "Pericolo", "Limite critico", "Monitoraggio", "Azione correttiva"]}
              rows={plan.ccp.map((c) => [<strong key="c">{c.code || c.id}</strong>, c.step, c.hazard, c.criticalLimit, c.monitoring || "—", c.correctiveAction || "—"])} />
          </Section>
        )}

        <Section icon={CalendarDays} title="Calendario dei controlli">
          <Table label="Controlli" head={["Controllo", "Registro", "Frequenza", "CCP", "Chi", "Istruzioni"]}
            rows={plan.controls.map((c) => [
              <strong key="t">{c.title}</strong>, regLabel(c.register), frequencyText(c.frequency),
              c.ccpId ? (ccpById[c.ccpId]?.code || c.ccpId) : "—", c.responsible === "admin" ? "Amministratore" : "Operatore",
              [c.instructions, c.manualRef && `(${c.manualRef})`].filter(Boolean).join(" ") || "—",
            ])} />
        </Section>

        <Section icon={Gauge} title="Limiti critici in uso">
          <Table label="Limiti" head={["Limite", "Valore", "Fonte"]}
            rows={Object.keys(DEFAULT_LIMITS).map((k) => [LIMIT_LABELS[k][0], `${limits[k]} ${LIMIT_LABELS[k][1]}`,
              plan.limits?.[k] !== undefined ? <StatusPill key="s" color={STATUS.info}>Manuale</StatusPill> : <span key="s" style={{ color: "var(--ink-soft)" }}>Predefinito</span>])} />
        </Section>

        {(plan.customRegisters || []).length > 0 && (
          <Section icon={ClipboardList} title="Registri previsti dal manuale">
            <Table label="Registri del manuale" head={["Registro", "Campi", "Non conforme se…"]}
              rows={plan.customRegisters.map((r) => [
                <strong key="l">{r.label}</strong>, r.fields.map((f) => f.label).join(", "),
                r.fields.flatMap((f) => [
                  typeof f.min === "number" && `${f.label} < ${f.min}`,
                  typeof f.max === "number" && `${f.label} > ${f.max}`,
                  typeof f.mustBe === "boolean" && `${f.label}: ${f.mustBe ? "no" : "sì"}`,
                  ...(f.options || []).filter((o) => o.nonConforming).map((o) => `${f.label}: ${o.label}`),
                ]).filter(Boolean).join(" · ") || "—",
              ])} />
          </Section>
        )}

        {(plan.documents || []).length > 0 && (
          <Section icon={FileText} title="Documenti e scadenze">
            <Table label="Documenti" head={["Documento", "Scadenza", "Stato"]}
              rows={plan.documents.map((d) => {
                const days = daysToExpiry(d.expiry);
                const pill = days === null ? <span key="p">—</span>
                  : days < 0 ? <StatusPill key="p" color={STATUS.danger}>Scaduto</StatusPill>
                  : days <= 30 ? <StatusPill key="p" color={STATUS.waiting}>{`Tra ${days} g`}</StatusPill>
                  : <StatusPill key="p" color={STATUS.ok}>Valido</StatusPill>;
                return [d.title, d.expiry ? displayValue({ type: "date" }, d.expiry) : "—", pill];
              })} />
          </Section>
        )}

        {plan.notes && <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>Note: {plan.notes}</div>}
      </div>
    </div>
  );
}

// Resoconto degli ultimi 30 giorni, in cima alla Home: si capisce a colpo
// d'occhio se è stato compilato tutto e, se no, cosa manca (con le date).
// Ogni voce mancante porta al registro giusto. Solo dati oggettivi, stato
// sempre scritto (mai affidato al solo colore), nessun linguaggio di
// "ritardo". Calcolo in core/statusReport.js.
import React from "react";
import { CalendarCheck, ChevronRight, Receipt } from "lucide-react";
import { StatusPill, STATUS, TYPE, SPACE, SecondaryButton } from "../../ui/shared";
import { ddmm } from "../../core/statusReport.js";

const MAX_ROWS = 5;

function datesText(m) {
  const shown = m.dates.slice(-4).map((d) => (m.kind === "week" ? `settimana del ${ddmm(d)}` : m.kind === "month" ? `mese di ${d.toLocaleDateString("it-IT", { month: "long" })}` : ddmm(d)));
  return (m.dates.length > 4 ? `${m.dates.length} volte, le ultime: ` : "") + shown.join(", ");
}

export default function MonthSummary({ report, onOpen, onPreview }) {
  const { days, from, to } = report.period;
  const voices = report.missing.reduce((n, m) => n + m.dates.length, 0);
  const noRecords = report.emptyDays.length === days;
  const ok = voices === 0 && !noRecords;
  const tone = ok ? STATUS.ok : noRecords ? STATUS.idle : STATUS.waiting;
  const title = noRecords ? `Ultimi ${days} giorni: nessuna registrazione`
    : ok ? `Ultimi ${days} giorni: tutto compilato`
    : `Ultimi ${days} giorni: ${voices === 1 ? "manca 1 voce" : `mancano ${voices} voci`}`;

  return (
    <section className="hc-card" aria-label={`Ultimi ${days} giorni`} data-testid="month-summary" style={{ padding: SPACE.lg, border: `2px solid ${tone}`, display: "flex", flexDirection: "column", gap: SPACE.md }}>
      <div style={{ display: "flex", alignItems: "center", gap: SPACE.sm, flexWrap: "wrap" }}>
        <CalendarCheck size={20} color={tone} aria-hidden />
        <StatusPill color={tone}>{ok ? "In regola" : noRecords ? "Nessun dato" : "Da recuperare"}</StatusPill>
      </div>
      <h2 className="hc-display" style={{ margin: 0, fontSize: TYPE.modalTitle, lineHeight: 1.2 }}>{title}</h2>
      <div style={{ fontSize: TYPE.body, color: "var(--ink-soft)" }} data-testid="month-summary-days">
        Tutto compilato in {report.completeDays} giorni su {days} ({ddmm(from)} – {ddmm(to)}).
        {report.emptyDays.length > 0 && !noRecords && ` ${report.emptyDays.length} ${report.emptyDays.length === 1 ? "giorno" : "giorni"} senza nessuna registrazione.`}
      </div>

      <div role="img" aria-label={`Un quadrato per giorno: ${report.completeDays} con tutto compilato, ${days - report.completeDays - report.emptyDays.length} con voci mancanti, ${report.emptyDays.length} senza registrazioni`}
        style={{ display: "grid", gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))`, gap: 3 }}>
        {report.days.map((d) => (
          <span key={d.date.toISOString()} title={`${ddmm(d.date)}: ${d.complete ? "tutto compilato" : d.anyRecord ? "voci mancanti" : "nessuna registrazione"}`}
            data-testid="month-day" data-state={d.complete ? "completo" : d.anyRecord ? "mancante" : "vuoto"}
            style={{
              aspectRatio: "1", borderRadius: 3, maxWidth: "100%",
              background: d.complete ? STATUS.ok : "transparent",
              border: `1.5px ${d.anyRecord ? "solid" : "dashed"} ${d.complete ? STATUS.ok : d.anyRecord ? STATUS.waiting : "var(--line)"}`,
            }} />
        ))}
      </div>
      <div style={{ display: "flex", gap: SPACE.md, flexWrap: "wrap", fontSize: TYPE.tiny, color: "var(--ink-soft)" }} aria-hidden>
        <span>■ tutto compilato</span><span>□ voci mancanti</span><span>┅ nessuna registrazione</span>
      </div>

      {report.missing.length > 0 && (
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }} aria-label="Cosa manca">
          {report.missing.slice(0, MAX_ROWS).map((m) => (
            <li key={m.key} style={{ borderTop: "1px solid var(--line)" }}>
              <button type="button" className="hc-row hc-btn" onClick={() => onOpen(m)} aria-label={`Apri ${m.label}`}
                style={{ width: "100%", minHeight: 48, display: "flex", alignItems: "center", gap: SPACE.md, padding: "6px 2px", border: "none", background: "none", color: "var(--ink)", cursor: "pointer", textAlign: "left" }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontWeight: 600, fontSize: TYPE.body }}>{m.label}</span>
                  <span style={{ display: "block", fontSize: TYPE.small, color: "var(--ink-soft)" }}>{datesText(m)}</span>
                </span>
                <span style={{ color: "var(--accent)", fontWeight: 600, fontSize: TYPE.small, display: "flex", alignItems: "center" }}>Apri <ChevronRight size={15} /></span>
              </button>
            </li>
          ))}
          {report.missing.length > MAX_ROWS && (
            <li style={{ borderTop: "1px solid var(--line)", padding: "10px 2px", fontSize: TYPE.small, color: "var(--ink-soft)" }}>
              E altre {report.missing.length - MAX_ROWS} voci: l'elenco completo è nello scontrino.
            </li>
          )}
        </ul>
      )}

      <div>
        <SecondaryButton type="button" onClick={onPreview}><Receipt size={16} /> Anteprima scontrino</SecondaryButton>
      </div>
    </section>
  );
}

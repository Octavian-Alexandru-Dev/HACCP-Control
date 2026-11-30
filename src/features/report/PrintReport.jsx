// Vista di stampa del report HACCP, aperta in una scheda separata da
// Report.jsx (sessionStorage, stesso meccanismo di PrintMenu.jsx nel
// progetto gemello: niente libreria PDF, il PDF lo genera "Stampa → Salva
// come PDF" del browser).
//
// La firma di un operatore compare SOLO sulle righe che quell'operatore ha
// effettivamente compilato da autenticato (payload.signatures[log.userId]):
// non viene mai applicata a una riga diversa da quella del suo autore, e
// data/ora restano sempre quelle reali di inserimento (Timestamp Firestore,
// non modificabili da questa schermata).
import React, { useState, useEffect } from "react";
import { formatDate, formatTime, formatTemperature, measuredAt, toDate } from "../../ui/shared";
import { buildTemperatureGrid, REPORT_HOURS } from "../../core/temperatureGrid.js";
import { isAnomaly, weekStart } from "../../core/checklists.js";
import { DEFAULT_LOGO } from "../../ui/branding.js";

// Ora della rilevazione; se il dato è arrivato al server molto dopo (es.
// registrato senza rete), lo si dichiara: "inviata il … alle …".
function TimeCell({ record }) {
  const measured = toDate(measuredAt(record));
  const received = toDate(record.createdAt);
  const late = measured && received && Math.abs(received - measured) > 10 * 60 * 1000;
  return (
    <td>
      {formatTime(measured)}
      {late && <div className="hc-print-received">inviata {formatDate(received)} {formatTime(received)}</div>}
    </td>
  );
}
import { registerById, displayValue } from "../../core/registers";

const REGISTER_LABELS = { produzione: "Produzioni" };

// Tabella generica di un registro a modulo: una colonna per campo
// dichiarato in registers.js, più esito/azione correttiva e firma.
function RegisterTable({ type, entries, suppliers, signatures, customDefs }) {
  const register = registerById(type, customDefs);
  const title = register?.label || REGISTER_LABELS[type] || type;
  const columns = register
    ? register.fields.map((f) => ({ key: f.key, label: f.label.replace(/ \(.*\)$/, ""), render: (v) => displayValue(f, v[f.key], { suppliers }) }))
    : [
        { key: "product", label: "Prodotto", render: (v) => v.product },
        { key: "lot", label: "Lotto", render: (v) => v.lot },
        { key: "quantity", label: "Quantità", render: (v) => v.quantity || "—" },
        { key: "expiry", label: "Scadenza", render: (v) => displayValue({ type: "date" }, v.expiry) },
        { key: "ingredients", label: "Ingredienti (lotto)", render: (v) => (v.ingredients || []).map((i) => `${i.name}${i.qty != null ? ` ${String(Math.round(i.qty * 1000) / 1000).replace(".", ",")} ${i.unit || ""}` : ""}${i.lotCode ? ` (${i.lotCode})` : ""}`).join(", ") || "—" },
      ];
  return (
    <section className="hc-print-section">
      <h2>{title}</h2>
      {entries.length === 0 ? (
        <p className="hc-print-empty">Nessuna registrazione nel periodo selezionato.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Data</th><th>Ora</th>
              {columns.map((c) => <th key={c.key}>{c.label}</th>)}
              {register && <th>Esito</th>}
              <th>Operatore</th><th>Firma</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id} className={e.nonConforming ? "hc-print-row-alert" : ""}>
                <td>{formatDate(measuredAt(e))}</td>
                <TimeCell record={e} />
                {columns.map((c) => <td key={c.key}>{c.render(e.values || {})}</td>)}
                {register && <td>{e.nonConforming ? `Non conforme: ${(e.reasons || []).join(", ")}. Azione: ${e.correctiveNote}` : "Conforme"}</td>}
                <td>{e.userName}</td>
                <td><SignatureCell userId={e.userId} userName={e.userName} signatures={signatures} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

const STORAGE_KEY = "hc-report-payload";

function SignatureCell({ userId, userName, signatures }) {
  const url = signatures?.[userId];
  return (
    <div className="hc-print-signature">
      {url ? <img src={url} alt={`Firma di ${userName}`} /> : <span className="hc-print-signature-placeholder">{userName}</span>}
    </div>
  );
}

// Registro temperature come la scheda cartacea del manuale: un blocco per
// giorno, una colonna per orario di controllo (10, 13, 18, 21), una riga
// per apparecchio con nome e zona (il range no: è sempre lo stesso e
// ripeterlo ogni giorno appesantisce la scheda; il fuori range è già
// segnalato sulla lettura); in fondo la firma del
// responsabile (chi ha registrato le letture del giorno) e le azioni
// correttive dei valori fuori range.
const DAY_FMT = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });

function TemperatureReading({ log }) {
  const received = toDate(log.createdAt);
  const late = received && Math.abs(received - log.at) > 10 * 60 * 1000;
  return (
    <div className={log.outOfRange ? "hc-print-reading hc-print-reading-alert" : "hc-print-reading"} data-testid="temperature-reading">
      <strong>{formatTemperature(log.value)}</strong>{log.outOfRange && " · fuori range"}
      <div className="hc-print-reading-meta">{formatTime(log.at)} · {log.userName}</div>
      {late && <div className="hc-print-received">inviata {formatDate(received)} {formatTime(received)}</div>}
      {log.editedAt && (
        <div className="hc-print-received" data-testid="reading-corrected">
          corretta da {log.editedByName} alle {formatTime(toDate(log.editedAt))}{log.original ? `, prima ${formatTemperature(log.original.value)}` : ""}
        </div>
      )}
    </div>
  );
}

function TemperatureTable({ logs, signatures, equipment }) {
  if (!logs) return null;
  const withTime = logs.map((l) => ({ ...l, at: toDate(measuredAt(l)) })).filter((l) => l.at);
  const rows = buildTemperatureGrid(withTime, { equipment: equipment || [] });
  const days = [...new Set(rows.map((r) => r.day))];
  return (
    <section className="hc-print-section">
      <h2>Registro temperature</h2>
      {rows.length === 0 && <p className="hc-print-empty">Nessuna rilevazione nel periodo selezionato.</p>}
      {days.map((day) => {
        const dayRows = rows.filter((r) => r.day === day);
        const dayLogs = dayRows.flatMap((r) => r.cells.flat());
        const authors = [...new Map(dayLogs.map((l) => [l.userId, l.userName])).entries()];
        const alerts = dayRows.flatMap((r) => r.cells.flat().filter((l) => l.outOfRange).map((l) => ({ ...l, equipmentName: r.equipmentName })));
        return (
          <table key={day} className="hc-print-temp-day" data-testid="temperature-day">
            <thead>
              <tr><th colSpan={REPORT_HOURS.length + 1} className="hc-print-day-title">Data: {DAY_FMT.format(dayRows[0].date)}</th></tr>
              <tr>
                <th>Apparecchio</th>
                {REPORT_HOURS.map((h) => <th key={h}>Ore {String(h).padStart(2, "0")}:00</th>)}
              </tr>
            </thead>
            <tbody>
              {dayRows.map((r) => (
                <tr key={r.equipmentId} data-testid="temperature-row">
                  <td>
                    <strong>{r.equipmentName}</strong>
                    {r.zoneName && <div className="hc-print-reading-meta">{r.zoneName}</div>}
                  </td>
                  {r.cells.map((cell, i) => (
                    <td key={i}>{cell.length ? cell.map((l) => <TemperatureReading key={l.id} log={l} />) : <span className="hc-print-empty-cell">—</span>}</td>
                  ))}
                </tr>
              ))}
              {alerts.length > 0 && (
                <tr className="hc-print-row-alert">
                  <td colSpan={REPORT_HOURS.length + 1}>
                    Azioni correttive: {alerts.map((a) => `${a.equipmentName} ore ${formatTime(a.at)}, ${formatTemperature(a.value)}: ${a.correctiveNote || "—"} (${a.userName})`).join(" · ")}
                  </td>
                </tr>
              )}
              <tr>
                <td colSpan={REPORT_HOURS.length + 1}>
                  <div className="hc-print-signoff">
                    <span>Firma del responsabile</span>
                    {authors.map(([uid, name]) => (
                      <span key={uid} className="hc-print-signoff-person">
                        <SignatureCell userId={uid} userName={name} signatures={signatures} />
                        <span className="hc-print-reading-meta">{name}</span>
                      </span>
                    ))}
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        );
      })}
    </section>
  );
}

// Check-list a domande come la scheda cartacea: una tabella per settimana,
// righe = domande, colonne = giorni; in ogni casella "✓" o l'anomalia con
// le azioni correttive scelte (numeri della scheda). In fondo data e firma
// del rilevatore di ogni giorno.
const WEEKDAY_FMT = new Intl.DateTimeFormat("it-IT", { weekday: "short", day: "2-digit", month: "2-digit" });

function ChecklistTable({ register, entries, signatures }) {
  const checklist = register.checklist;
  const withTime = entries.map((e) => ({ ...e, at: toDate(measuredAt(e)) })).filter((e) => e.at);
  const weeks = [...new Set(withTime.map((e) => weekStart(e.at).getTime()))].sort((a, b) => a - b);
  return (
    <section className="hc-print-section">
      <h2>{register.label}</h2>
      {withTime.length === 0 && <p className="hc-print-empty">Nessuna registrazione nel periodo selezionato.</p>}
      {weeks.map((w) => {
        const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(w); d.setDate(d.getDate() + i); return d; });
        const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
        // L'ultima compilazione del giorno è quella che conta sulla scheda.
        const byDay = days.map((d) => withTime.filter((e) => sameDay(e.at, d)).sort((a, b) => b.at - a.at)[0] || null);
        return (
          <table key={w} className="hc-print-checklist" data-testid="checklist-week">
            <thead>
              <tr><th colSpan={8} className="hc-print-day-title">Settimana dal {formatDate(days[0])} al {formatDate(days[6])}</th></tr>
              <tr><th>Controllo da eseguire</th>{days.map((d) => <th key={d.getTime()}>{WEEKDAY_FMT.format(d)}</th>)}</tr>
            </thead>
            <tbody>
              {checklist.questions.map((q) => (
                <tr key={q.id}>
                  <td>{q.text}</td>
                  {byDay.map((e, i) => {
                    if (!e) return <td key={i} className="hc-print-empty-cell">—</td>;
                    const a = e.values?.answers?.[q.id];
                    if (!isAnomaly(q, a)) return <td key={i}>{typeof a === "boolean" ? "✓" : "—"}</td>;
                    const idx = (e.values?.actions?.[q.id] || []).map((n) => n + 1);
                    const note = e.values?.notes?.[q.id];
                    return <td key={i} className="hc-print-reading-alert"><strong>Anomalia</strong><div className="hc-print-reading-meta">{[idx.length && `AC ${idx.join(", ")}`, note].filter(Boolean).join(" · ")}</div></td>;
                  })}
                </tr>
              ))}
              <tr>
                <td>Data e firma del rilevatore</td>
                {byDay.map((e, i) => (
                  <td key={i}>{e ? (<><div className="hc-print-reading-meta">{formatTime(e.at)} · {e.userName}</div><SignatureCell userId={e.userId} userName={e.userName} signatures={signatures} /></>) : null}</td>
                ))}
              </tr>
            </tbody>
          </table>
        );
      })}
      {withTime.length > 0 && (
        <p className="hc-print-legend">
          Azioni correttive (AC): {checklist.questions.map((q) => `${q.short}: ${q.actions.map((a, i) => `${i + 1}. ${a}`).join(" ")}`).join(" — ")}
        </p>
      )}
    </section>
  );
}

function CleaningTable({ logs, signatures }) {
  if (!logs) return null;
  return (
    <section className="hc-print-section">
      <h2>Piano di pulizia</h2>
      {logs.length === 0 ? (
        <p className="hc-print-empty">Nessuna esecuzione registrata nel periodo selezionato.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Data</th><th>Ora</th><th>Zona</th><th>Mansione</th><th>Operatore</th><th>Firma</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.id}>
                <td>{formatDate(measuredAt(log))}</td>
                <TimeCell record={log} />
                <td>{log.zoneName}</td>
                <td>{log.taskName}</td>
                <td>{log.userName}</td>
                <td><SignatureCell userId={log.userId} userName={log.userName} signatures={signatures} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export default function PrintReport() {
  const [payload] = useState(() => {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    document.title = "Report HACCP";
  }, []);

  if (!payload) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center" }}>
        Nessun report da mostrare. Apri questa pagina dal pulsante "Genera PDF" in "Esporta report".
      </div>
    );
  }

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

      <div className="hc-print-page">
        <header className="hc-print-header">
          <img className="hc-print-logo" src={payload.logo || DEFAULT_LOGO} alt="Logo del locale" data-testid="report-logo" />
          <div className="hc-print-title">Report HACCP</div>
          <div className="hc-print-meta">
            Periodo: {payload.from} - {payload.to} · {payload.zoneLabel} · {payload.equipmentLabel}
          </div>
          <div className="hc-print-meta">
            Generato il {formatDate(new Date(payload.generatedAt))} alle {formatTime(new Date(payload.generatedAt))}
            {payload.generatedByName && ` da ${payload.generatedByName}`}
          </div>
        </header>

        <TemperatureTable logs={payload.temperatureLogs} signatures={payload.signatures} equipment={payload.equipment} />
        <CleaningTable logs={payload.cleaningLogs} signatures={payload.signatures} />
        {(payload.registerTypes || []).map((type) => (registerById(type, payload.customRegisters || [])?.kind === "checklist" ? (
          <ChecklistTable
            key={type}
            register={registerById(type, payload.customRegisters || [])}
            entries={(payload.registerEntries || []).filter((e) => e.registerType === type)}
            signatures={payload.signatures}
          />
        ) : (
          <RegisterTable
            key={type}
            type={type}
            entries={(payload.registerEntries || []).filter((e) => e.registerType === type)}
            suppliers={payload.suppliers || []}
            customDefs={payload.customRegisters || []}
            signatures={payload.signatures}
          />
        )))}
      </div>
    </>
  );
}

export function PrintStyle() {
  return (
    <style>{`
      body { margin: 0; background: #fff; color: #1B1F1C; font-family: 'Roboto', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
      .hc-print-toolbar {
        position: sticky; top: 0; display: flex; align-items: center; justify-content: space-between;
        gap: 12px; padding: 10px 16px; background: #1A1A1A; color: #fff; font-size: 13px;
      }
      .hc-print-toolbar button {
        padding: 7px 14px; border: none; border-radius: 6px; background: #fff; color: #1A1A1A;
        font-weight: 600; cursor: pointer; font-size: 13px;
      }
      .hc-print-page { max-width: 900px; margin: 0 auto; padding: 24px; }
      .hc-print-header { border-bottom: 2px solid #1A1A1A; padding-bottom: 12px; margin-bottom: 20px; }
      .hc-print-title { font-size: 22px; font-weight: 700; color: #1A1A1A; }
      .hc-print-meta { font-size: 12px; color: #5B6660; margin-top: 2px; }
      .hc-print-section { margin-bottom: 28px; }
      .hc-print-section h2 { font-size: 15px; font-weight: 700; margin: 0 0 8px; }
      .hc-print-received { font-size: 9px; color: #777; }
      .hc-print-empty { font-size: 12px; color: #5B6660; }
      table { width: 100%; border-collapse: collapse; font-size: 11px; }
      th, td { text-align: left; padding: 5px 6px; border-bottom: 1px solid #ddd; vertical-align: middle; }
      th { font-size: 10px; text-transform: uppercase; letter-spacing: 0.4px; color: #5B6660; border-bottom: 1.5px solid #1A1A1A; }
      .hc-print-row-alert td { font-weight: 600; }
      /* Firma (600×200, già ritagliata sul tratto): alta come una firma su
         carta, circa 13 mm, ben più grande del nome stampato accanto (11px).
         Nelle colonne strette si restringe in proporzione. */
      .hc-print-signature { min-height: 48px; display: flex; align-items: center; }
      .hc-print-signature img { display: block; height: 48px; width: auto; max-width: 100%; object-fit: contain; }
      .hc-print-signature-placeholder { font-size: 10px; font-style: italic; color: #999; }
      .hc-print-header { display: grid; grid-template-columns: auto 1fr; column-gap: 16px; align-items: center; }
      .hc-print-logo { grid-row: span 3; max-height: 64px; max-width: 160px; object-fit: contain; }
      .hc-print-temp-day, .hc-print-checklist { margin-bottom: 14px; }
      .hc-print-temp-day td, .hc-print-checklist td { vertical-align: top; }
      .hc-print-day-title { font-size: 12px !important; text-transform: none !important; letter-spacing: 0 !important; color: #1A1A1A !important; background: #F2F0ED; }
      .hc-print-reading { margin-bottom: 3px; }
      .hc-print-reading-alert, .hc-print-reading-alert strong { color: #B3261E; }
      .hc-print-reading-meta { font-size: 9px; color: #5B6660; }
      .hc-print-empty-cell { color: #bbb; }
      .hc-print-signoff { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; font-size: 10px; text-transform: uppercase; letter-spacing: .4px; color: #5B6660; }
      .hc-print-signoff-person { display: inline-flex; flex-direction: column; text-transform: none; letter-spacing: 0; }
      .hc-print-checklist td:first-child { width: 34%; }
      .hc-print-legend { font-size: 9px; color: #5B6660; line-height: 1.4; }
      table.hc-print-temp-day, table.hc-print-checklist { break-inside: avoid; }
      @media print {
        .no-print { display: none !important; }
        .hc-print-page { max-width: none; padding: 0; }
        thead { display: table-header-group; }
        tr { break-inside: avoid; }
        @page { size: A4; margin: 15mm 12mm; }
      }
    `}</style>
  );
}

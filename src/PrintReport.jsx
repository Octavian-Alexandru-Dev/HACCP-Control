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
import { formatDate, formatTime, formatTemperature, measuredAt, toDate } from "./shared";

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
import { registerById, displayValue } from "./registers";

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

function TemperatureTable({ logs, signatures }) {
  if (!logs) return null;
  return (
    <section className="hc-print-section">
      <h2>Registro temperature</h2>
      {logs.length === 0 ? (
        <p className="hc-print-empty">Nessuna rilevazione nel periodo selezionato.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Data</th><th>Ora</th><th>Zona</th><th>Apparecchio</th><th>Valore</th><th>Esito</th><th>Nota</th><th>Operatore</th><th>Firma</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.id} className={log.outOfRange ? "hc-print-row-alert" : ""}>
                <td>{formatDate(measuredAt(log))}</td>
                <TimeCell record={log} />
                <td>{log.zoneName}</td>
                <td>{log.equipmentName}</td>
                <td>{formatTemperature(log.value)}</td>
                <td>{log.outOfRange ? "Fuori range" : "Regolare"}</td>
                <td>{log.correctiveNote || "—"}</td>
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
          <div className="hc-print-title">Report HACCP</div>
          <div className="hc-print-meta">
            Periodo: {payload.from} - {payload.to} · {payload.zoneLabel} · {payload.equipmentLabel}
          </div>
          <div className="hc-print-meta">
            Generato il {formatDate(new Date(payload.generatedAt))} alle {formatTime(new Date(payload.generatedAt))}
            {payload.generatedByName && ` da ${payload.generatedByName}`}
          </div>
        </header>

        <TemperatureTable logs={payload.temperatureLogs} signatures={payload.signatures} />
        <CleaningTable logs={payload.cleaningLogs} signatures={payload.signatures} />
        {(payload.registerTypes || []).map((type) => (
          <RegisterTable
            key={type}
            type={type}
            entries={(payload.registerEntries || []).filter((e) => e.registerType === type)}
            suppliers={payload.suppliers || []}
            customDefs={payload.customRegisters || []}
            signatures={payload.signatures}
          />
        ))}
      </div>
    </>
  );
}

function PrintStyle() {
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
      .hc-print-signature { height: 26px; display: flex; align-items: center; }
      .hc-print-signature img { max-height: 24px; max-width: 90px; }
      .hc-print-signature-placeholder { font-size: 10px; font-style: italic; color: #999; }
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

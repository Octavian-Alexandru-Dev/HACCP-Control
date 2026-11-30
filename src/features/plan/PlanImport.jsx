// Importazione del manuale HACCP (piano JSON, schema in
// docs/piano-haccp.schema.json). Sta in Impostazioni (solo admin): si usa
// una volta, o a ogni revisione del manuale, quindi non occupa la Home né
// l'Anagrafica. Flusso in tre passi, niente scritture prima della
// conferma: scegli il file → controllo con errori leggibili o riepilogo di
// cosa verrà creato/aggiornato → "Importa piano".
//
// "Esporta piano aggiornato": quando cambiano apparecchi, zone, pulizie o
// fornitori, si aggiorna l'Anagrafica e da qui si scarica lo stesso piano
// (stesso formato, reimportabile) ricostruito dall'anagrafica, con l'elenco
// delle modifiche; e un allegato da stampare per la revisione del manuale
// (core/planExport.js, PrintPlan.jsx).
import React, { useState, useEffect, useRef } from "react";
import { Check, Trash2, Upload, BookText, AlertTriangle, Download, Printer, RefreshCw } from "lucide-react";
import { PrimaryButton, SecondaryButton, TYPE, SPACE } from "../../ui/shared";
import { parsePlanText, previewPlanImport, importPlan, removePlan, loadUpdatedPlan } from "./plan";
import { planFileName } from "../../core/planExport.js";
import { PLAN_PRINT_KEY } from "./PrintPlan.jsx";
import { useStaffSession } from "../../staff/staff-shared";

function PlanExport({ planDoc, session }) {
  const [result, setResult] = useState(null); // { plan, changeLines }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const prepare = async () => {
    setBusy(true);
    setError("");
    try {
      setResult(await loadUpdatedPlan(planDoc));
    } catch (err) {
      console.error("[piano] Esportazione non riuscita:", err);
      setError("Impossibile leggere l'anagrafica. Riprova.");
    } finally {
      setBusy(false);
    }
  };

  const download = () => {
    const blob = new Blob([`${JSON.stringify(result.plan, null, 2)}\n`], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = planFileName(result.plan);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const print = () => {
    sessionStorage.setItem(PLAN_PRINT_KEY, JSON.stringify({ ...result, generatedAt: new Date().toISOString(), generatedByName: session.name }));
    window.open("/?print=piano", "_blank");
  };

  return (
    <div role="region" aria-label="Esporta piano aggiornato" style={{ marginTop: SPACE.lg, paddingTop: SPACE.md, borderTop: "1px solid var(--line)" }}>
      <div style={{ fontWeight: 700, fontSize: TYPE.body, marginBottom: 4 }}>Esporta piano aggiornato</div>
      <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginBottom: SPACE.md, lineHeight: 1.5 }}>
        Sono cambiati apparecchi, zone, pulizie o fornitori? Aggiorna l'Anagrafica, poi scarica il piano ricostruito da lì
        (stesso formato, si può reimportare) e l'allegato da stampare con le modifiche, per la revisione del manuale con il consulente.
        Limiti, CCP e documenti restano quelli del piano importato.
      </div>
      <SecondaryButton onClick={prepare} disabled={busy}><RefreshCw size={15} /> {busy ? "Lettura dell'anagrafica…" : "Prepara piano aggiornato"}</SecondaryButton>
      {error && <div role="alert" style={{ marginTop: SPACE.sm, color: "var(--danger)", fontSize: TYPE.small }}>{error}</div>}
      {result && (
        <div data-testid="plan-export" style={{ marginTop: SPACE.md, background: "var(--bg-alt)", borderRadius: 10, padding: SPACE.md, fontSize: TYPE.small }}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>
            {result.changeLines.length === 0 ? "Nessuna modifica rispetto al piano importato." : `Modifiche rispetto al piano importato (${result.changeLines.length}):`}
          </div>
          {result.changeLines.length > 0 && (
            <ul aria-label="Modifiche" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
              {result.changeLines.map((l) => <li key={l}>{l}</li>)}
            </ul>
          )}
          <div style={{ display: "flex", gap: SPACE.sm, marginTop: SPACE.md, flexWrap: "wrap" }}>
            <PrimaryButton onClick={download}><Download size={15} /> Scarica il piano (JSON)</PrimaryButton>
            <SecondaryButton onClick={print}><Printer size={15} /> Stampa l'allegato</SecondaryButton>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PlanImport({ planDoc, focus }) {
  const session = useStaffSession();
  const ref = useRef(null);
  const fileRef = useRef(null);
  const [pending, setPending] = useState(null); // { plan, fileName, preview }
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => { if (focus) ref.current?.scrollIntoView({ block: "start" }); }, [focus]);

  const load = async (plan, fileName, parseErrors = []) => {
    setMessage("");
    setPending(null);
    setErrors(parseErrors);
    if (parseErrors.length > 0) return;
    setBusy(true);
    try {
      setPending({ plan, fileName, preview: await previewPlanImport(plan) });
    } catch (err) {
      console.error("[piano] Anteprima non riuscita:", err);
      setErrors(["Impossibile leggere l'anagrafica attuale. Riprova."]);
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const { plan, errors: errs } = parsePlanText(await file.text());
    load(plan, file.name, errs);
  };

  const confirmImport = async () => {
    if (planDoc?.plan && !window.confirm("Sostituire il piano HACCP attuale con questo? Le registrazioni già fatte restano.")) return;
    setBusy(true);
    try {
      await importPlan(pending.plan, { userName: session.name, fileName: pending.fileName });
      setPending(null);
      setMessage("Piano importato: la dashboard ora segue il manuale.");
    } catch (err) {
      console.error("[piano] Importazione non riuscita:", err);
      setErrors(["Importazione non riuscita. Riprova."]);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm("Togliere il piano HACCP? Anagrafica e registrazioni restano; la dashboard torna ai controlli di base.")) return;
    await removePlan();
    setMessage("Piano rimosso.");
  };

  const p = pending?.preview;
  const line = (label, c) => c && c.total > 0 && <li key={label}>{label}: {c.total} ({c.created} nuovi, {c.updated} già presenti aggiornati)</li>;

  return (
    <div ref={ref} className="hc-card" style={{ padding: SPACE.lg, borderLeft: "4px solid var(--accent)" }} aria-label="Piano HACCP" role="region">
      <div className="hc-display" style={{ fontSize: TYPE.lead + 1, marginBottom: SPACE.xs, display: "flex", alignItems: "center", gap: SPACE.sm }}>
        <BookText size={18} color="var(--accent)" /> Piano HACCP
      </div>
      <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginBottom: SPACE.md, lineHeight: 1.5 }}>
        Importa il file JSON generato dal manuale di autocontrollo del locale: crea zone, apparecchi, pulizie e fornitori,
        imposta i limiti critici e il calendario dei controlli della dashboard. Formato e istruzioni per l'agente:
        <code> docs/piano-haccp.md</code>.
      </div>
      {planDoc?.plan ? (
        <div style={{ fontSize: TYPE.body, marginBottom: SPACE.md }} data-testid="current-plan">
          In uso: <strong>{planDoc.plan.establishment.name}</strong>
          {planDoc.plan.establishment.manualVersion ? ` · ${planDoc.plan.establishment.manualVersion}` : ""} ·{" "}
          {planDoc.plan.controls.length} controlli
        </div>
      ) : (
        <div style={{ fontSize: TYPE.body, marginBottom: SPACE.md }} data-testid="current-plan">Nessun piano in uso: la dashboard mostra i controlli di base.</div>
      )}

      <input ref={fileRef} type="file" accept="application/json,.json" onChange={onFile} style={{ display: "none" }} aria-label="File del piano HACCP" />
      <div style={{ display: "flex", gap: SPACE.sm, flexWrap: "wrap" }}>
        <PrimaryButton onClick={() => fileRef.current?.click()} disabled={busy}><Upload size={15} /> Scegli file del piano</PrimaryButton>
        {planDoc?.plan && <SecondaryButton onClick={remove} disabled={busy}><Trash2 size={15} /> Rimuovi piano</SecondaryButton>}
      </div>

      {errors.length > 0 && (
        <div role="alert" style={{ marginTop: SPACE.md, background: "var(--danger-soft)", borderRadius: 10, padding: SPACE.md, fontSize: TYPE.small }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center", fontWeight: 700, color: "var(--danger)", marginBottom: 6 }}>
            <AlertTriangle size={15} /> Il file non è un piano valido ({errors.length} {errors.length === 1 ? "problema" : "problemi"}). Nulla è stato importato.
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
            {errors.slice(0, 30).map((e) => <li key={e}>{e}</li>)}
          </ul>
          {errors.length > 30 && <div>… e altri {errors.length - 30}.</div>}
        </div>
      )}

      {p && (
        <div style={{ marginTop: SPACE.md, background: "var(--bg-alt)", borderRadius: 10, padding: SPACE.md, fontSize: TYPE.small }} data-testid="plan-preview">
          <div style={{ fontWeight: 700, fontSize: TYPE.body, marginBottom: 6 }}>
            {pending.plan.establishment.name}{pending.plan.establishment.manualVersion ? ` · ${pending.plan.establishment.manualVersion}` : ""} — pronto da importare
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
            {line("Zone", p.zones)}
            {line("Apparecchiature", p.equipment)}
            {line("Mansioni di pulizia", p.cleaningTasks)}
            {line("Fornitori", p.suppliers)}
            <li>Controlli in calendario: {p.controls}</li>
            {p.ccp > 0 && <li>Punti critici (CCP): {p.ccp}</li>}
            {p.customRegisters > 0 && <li>Registri aggiuntivi del manuale: {p.customRegisters}</li>}
            {p.documents > 0 && <li>Documenti con scadenza: {p.documents}</li>}
            <li>Registri attivi: {p.enabledRegisters.join(", ") || "—"}</li>
            {p.hiddenRegisters.length > 0 && <li>Registri nascosti (non previsti dal manuale): {p.hiddenRegisters.join(", ")}</li>}
          </ul>
          <div style={{ display: "flex", gap: SPACE.sm, marginTop: SPACE.md }}>
            <PrimaryButton onClick={confirmImport} disabled={busy}><Check size={15} /> {busy ? "Importazione…" : "Importa piano"}</PrimaryButton>
            <SecondaryButton onClick={() => setPending(null)} disabled={busy}>Annulla</SecondaryButton>
          </div>
        </div>
      )}
      {message && <div role="status" style={{ marginTop: SPACE.md, color: "var(--ok)", fontWeight: 600, fontSize: TYPE.small }}>{message}</div>}
      <PlanExport planDoc={planDoc} session={session} />
    </div>
  );
}


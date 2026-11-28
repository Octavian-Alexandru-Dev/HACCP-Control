// Percorso guidato di una check-list a domande (es. "Check-list inizio
// lavoro" della scheda del consulente): una domanda per volta con due
// pulsanti grandi Sì / No. Se la risposta è un'anomalia si scelgono le
// azioni correttive previste dalla scheda (più una nota facoltativa) prima
// di andare avanti; alla fine un riepilogo e "Registra". La voce finisce
// nei registri come le altre (registerEntries), non conforme se c'è
// almeno un'anomalia, con l'azione correttiva scritta per esteso.
import React, { useState } from "react";
import { ChevronLeft, Check, AlertTriangle, Save } from "lucide-react";
import { PrimaryButton, SecondaryButton, TextArea, StatusPill, ErrorLine, STATUS, TYPE, SPACE, formatTime, measuredAt, toDate } from "../../ui/shared";
import { recordRegisterEntry } from "./registerEntries";
import {
  isAnomaly, checklistAnomalies, checklistMissing, checklistReasons, checklistCorrectiveNote, emptyChecklistValues,
} from "../../core/checklists.js";

const BIG = { minHeight: 64, fontSize: TYPE.lead, flex: 1, justifyContent: "center" };

export default function ChecklistWizard({ register, session, control, todayEntries = [] }) {
  const checklist = register.checklist;
  const total = checklist.questions.length;
  const [step, setStep] = useState(0); // total = riepilogo
  const [values, setValues] = useState(emptyChecklistValues);
  const [error, setError] = useState("");
  const [savedAt, setSavedAt] = useState(null);
  // Domanda riaperta dal riepilogo: dopo la risposta si torna al riepilogo.
  const [fromSummary, setFromSummary] = useState(false);

  const q = checklist.questions[step];
  const answer = q ? values.answers[q.id] : undefined;
  const anomaly = q ? isAnomaly(q, answer) : false;
  const chosen = q ? values.actions[q.id] || [] : [];
  const note = q ? values.notes[q.id] || "" : "";
  const canGoOn = q && typeof answer === "boolean" && (!anomaly || chosen.length > 0 || note.trim());

  const setAnswer = (yes) => {
    setValues((v) => ({ ...v, answers: { ...v.answers, [q.id]: yes } }));
    // Risposta regolare: si passa subito alla domanda dopo.
    if (!isAnomaly(q, yes)) next();
  };
  const next = () => setStep((s) => (fromSummary ? total : s + 1));
  const toggleAction = (i) => setValues((v) => {
    const cur = v.actions[q.id] || [];
    return { ...v, actions: { ...v.actions, [q.id]: cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i].sort() } };
  });

  const save = () => {
    setError("");
    const { unanswered, withoutAction } = checklistMissing(checklist, values);
    if (unanswered.length || withoutAction.length) {
      setError("Rispondi a tutte le domande e scegli l'azione correttiva per ogni anomalia.");
      return;
    }
    const { saved } = recordRegisterEntry({
      registerType: register.id, values, reasons: checklistReasons(checklist, values),
      correctiveNote: checklistCorrectiveNote(checklist, values),
      userId: session.user.uid, userName: session.name, controlId: control?.id || null,
    });
    setSavedAt(new Date());
    setValues(emptyChecklistValues());
    setFromSummary(false);
    setStep(0);
    saved.catch((err) => {
      console.error("[check-list] Salvataggio non riuscito:", err);
      setSavedAt(null);
      setError("Salvataggio non riuscito. Riprova.");
    });
  };

  const last = todayEntries[0];

  return (
    <section className="hc-card" aria-label={register.label} style={{ padding: SPACE.lg, marginBottom: SPACE.xl }}>
      {last && !savedAt && (
        <div role="note" style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginBottom: SPACE.md }}>
          Già compilata oggi da {last.userName} alle {formatTime(toDate(measuredAt(last)))}: puoi compilarla di nuovo se serve.
        </div>
      )}
      {savedAt && (
        <div role="status" style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--ok)", fontWeight: 600, marginBottom: SPACE.md }}>
          <Check size={16} /> Check-list registrata alle {formatTime(savedAt)}
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: TYPE.small, color: "var(--ink-soft)", marginBottom: 6 }}>
        <span>{step < total ? `Domanda ${step + 1} di ${total}` : "Riepilogo"}</span>
        {step > 0 && (
          <SecondaryButton onClick={() => setStep((s) => s - 1)} style={{ minHeight: 40 }}><ChevronLeft size={15} /> Indietro</SecondaryButton>
        )}
      </div>
      <div role="progressbar" aria-label="Avanzamento" aria-valuemin={0} aria-valuemax={total} aria-valuenow={step}
        style={{ height: 6, background: "var(--bg-alt)", borderRadius: 3, marginBottom: SPACE.lg, overflow: "hidden" }}>
        <div style={{ width: `${(step / total) * 100}%`, height: "100%", background: "var(--accent)", transition: "width .2s" }} />
      </div>

      {q ? (
        <div data-testid="checklist-question">
          <h2 style={{ fontSize: TYPE.heading, margin: `0 0 ${SPACE.lg}px`, lineHeight: 1.35 }}>{q.text}</h2>
          <div style={{ display: "flex", gap: SPACE.md, marginBottom: SPACE.lg }}>
            <PrimaryButton aria-pressed={answer === true} onClick={() => setAnswer(true)}
              style={{ ...BIG, ...(answer === false ? { background: "var(--card)", color: "var(--ink)", border: "1px solid var(--line)" } : {}) }}>Sì</PrimaryButton>
            <PrimaryButton aria-pressed={answer === false} onClick={() => setAnswer(false)}
              style={{ ...BIG, ...(answer === true ? { background: "var(--card)", color: "var(--ink)", border: "1px solid var(--line)" } : {}) }}>No</PrimaryButton>
          </div>
          {anomaly && (
            <div role="group" aria-label="Azione correttiva" style={{ borderLeft: "4px solid var(--danger)", paddingLeft: SPACE.md, marginBottom: SPACE.lg }}>
              <div style={{ display: "flex", gap: 6, alignItems: "center", fontWeight: 700, color: "var(--danger)", marginBottom: SPACE.sm }}>
                <AlertTriangle size={16} /> Anomalia: scegli l'azione correttiva
              </div>
              {q.actions.map((a, i) => (
                <label key={a} style={{ display: "flex", alignItems: "center", gap: SPACE.sm, minHeight: 48, cursor: "pointer", fontSize: TYPE.body }}>
                  <input type="checkbox" checked={chosen.includes(i)} onChange={() => toggleAction(i)} style={{ width: 22, height: 22 }} />
                  {i + 1}. {a}
                </label>
              ))}
              <TextArea aria-label="Nota (facoltativa)" rows={2} placeholder="Nota (facoltativa)" value={note}
                onChange={(e) => setValues((v) => ({ ...v, notes: { ...v.notes, [q.id]: e.target.value } }))} />
              <PrimaryButton onClick={next} disabled={!canGoOn} style={{ marginTop: SPACE.md }}>Avanti</PrimaryButton>
            </div>
          )}
        </div>
      ) : (
        <div data-testid="checklist-summary">
          <ul style={{ listStyle: "none", padding: 0, margin: `0 0 ${SPACE.lg}px` }}>
            {checklist.questions.map((x, i) => {
              const a = values.answers[x.id];
              const bad = isAnomaly(x, a);
              const anomalyInfo = bad ? checklistAnomalies(checklist, values).find((y) => y.question.id === x.id) : null;
              return (
                <li key={x.id} style={{ padding: `${SPACE.sm}px 0`, borderBottom: "1px solid var(--line)" }}>
                  <button type="button" onClick={() => { setFromSummary(true); setStep(i); }} className="hc-btn"
                    style={{ all: "unset", cursor: "pointer", display: "flex", gap: SPACE.sm, alignItems: "center", width: "100%", minHeight: 40 }}>
                    <span style={{ flex: 1, fontSize: TYPE.body }}>{x.text}</span>
                    <StatusPill color={typeof a !== "boolean" ? STATUS.idle : bad ? STATUS.danger : STATUS.ok}>
                      {typeof a !== "boolean" ? "Da rispondere" : a ? "Sì" : "No"}
                    </StatusPill>
                  </button>
                  {anomalyInfo && (
                    <div style={{ fontSize: TYPE.small, color: "var(--danger)", marginTop: 2 }}>
                      Azione: {[...anomalyInfo.actions, anomalyInfo.note].filter(Boolean).join("; ")}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <ErrorLine>{error}</ErrorLine>
          <PrimaryButton onClick={save}><Save size={16} /> Registra check-list</PrimaryButton>
        </div>
      )}
    </section>
  );
}

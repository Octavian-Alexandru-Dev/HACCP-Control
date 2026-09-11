// Schermata admin per popolare in automatico il registro temperature e il
// piano di pulizia con valori casuali ma plausibili (Sparkles nel menu),
// utile per demo/test invece di inserire a mano decine di voci una per una.
//
// Le voci generate sono sempre marcate `source: "demo"` (vedi demoData.js):
// mai confuse con una registrazione reale, escluse dai PDF per le ispezioni
// ASL (Report.jsx) e rimovibili in blocco da qui. Il banner qui sotto lo
// ricorda esplicitamente: questo è uno strumento per popolare l'app, non un
// modo per produrre prove di conformità false.
import React, { useState, useEffect, useMemo } from "react";
import { Sparkles, AlertTriangle, Thermometer, SprayCan, Trash2 } from "lucide-react";
import { TopBar, Field, Select, PrimaryButton, SecondaryButton, EmptyState, TYPE, SPACE } from "./shared";
import { useStaffSession } from "./staff-shared";
import { subscribeZones } from "./zones";
import { subscribeEquipment, activeEquipment } from "./equipment";
import { subscribeCleaningTasks, activeCleaningTasks } from "./cleaningTasks";
import { generateDemoTemperatureLogs, generateDemoCleaningLogs, deleteAllDemoData } from "./demoData";

const DAYS_OPTIONS = [
  { value: "1", label: "Oggi" },
  { value: "7", label: "Ultimi 7 giorni" },
  { value: "14", label: "Ultimi 14 giorni" },
  { value: "30", label: "Ultimo mese" },
];

function ResultNote({ result }) {
  if (!result) return null;
  return (
    <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginTop: SPACE.sm }}>{result}</div>
  );
}

export default function DemoData({ onBack }) {
  const session = useStaffSession();
  const [zones, setZones] = useState([]);
  const [equipmentList, setEquipmentList] = useState([]);
  const [cleaningTasks, setCleaningTasks] = useState([]);
  const [days, setDays] = useState("7");
  const [busy, setBusy] = useState(null); // "temperature" | "pulizie" | "elimina" | null
  const [tempResult, setTempResult] = useState("");
  const [cleanResult, setCleanResult] = useState("");
  const [deleteResult, setDeleteResult] = useState("");
  const [error, setError] = useState("");

  useEffect(() => subscribeZones(setZones, (err) => console.error("[dati-demo] Errore lettura zone:", err)), []);
  useEffect(() => subscribeEquipment(setEquipmentList, (err) => console.error("[dati-demo] Errore lettura apparecchiature:", err)), []);
  useEffect(() => subscribeCleaningTasks(setCleaningTasks, (err) => console.error("[dati-demo] Errore lettura piano pulizie:", err)), []);

  const equipmentActive = useMemo(() => activeEquipment(equipmentList), [equipmentList]);
  const tasksActive = useMemo(() => activeCleaningTasks(cleaningTasks), [cleaningTasks]);

  if (session.status !== "ready") return null;

  const runTemperature = async () => {
    setError(""); setTempResult(""); setBusy("temperature");
    try {
      const { created, skipped } = await generateDemoTemperatureLogs({
        equipmentList: equipmentActive, days: Number(days), userId: session.user.uid, userName: session.name,
      });
      setTempResult(
        created === 0
          ? "Nessuna nuova lettura: il periodo scelto è già completo."
          : `Creat${created === 1 ? "a" : "e"} ${created} lettur${created === 1 ? "a" : "e"}${skipped > 0 ? ` (${skipped} già presenti, non duplicate)` : ""}.`
      );
    } catch (err) {
      console.error("[dati-demo] Generazione temperature fallita:", err);
      setError("Generazione del registro temperature non riuscita. Riprova.");
    } finally {
      setBusy(null);
    }
  };

  const runCleaning = async () => {
    setError(""); setCleanResult(""); setBusy("pulizie");
    try {
      const { created } = await generateDemoCleaningLogs({
        tasks: tasksActive, days: Number(days), userId: session.user.uid, userName: session.name,
      });
      setCleanResult(created === 0 ? "Nessun nuovo completamento: il periodo scelto è già completo." : `Creat${created === 1 ? "o" : "i"} ${created} completament${created === 1 ? "o" : "i"}.`);
    } catch (err) {
      console.error("[dati-demo] Generazione pulizie fallita:", err);
      setError("Generazione del piano di pulizia non riuscita. Riprova.");
    } finally {
      setBusy(null);
    }
  };

  const runDelete = async () => {
    setError(""); setDeleteResult(""); setBusy("elimina");
    try {
      const { deleted } = await deleteAllDemoData();
      setDeleteResult(deleted === 0 ? "Nessun dato demo da eliminare." : `Eliminat${deleted === 1 ? "o" : "i"} ${deleted} record demo.`);
      setTempResult(""); setCleanResult("");
    } catch (err) {
      console.error("[dati-demo] Eliminazione dati demo fallita:", err);
      setError("Eliminazione dei dati demo non riuscita. Riprova.");
    } finally {
      setBusy(null);
    }
  };

  const hasEquipment = equipmentActive.length > 0;
  const hasTasks = tasksActive.length > 0;

  return (
    <div className="hc-root">
      <TopBar title="Dati demo" onBack={onBack} />
      <div style={{ maxWidth: 560, margin: "0 auto", padding: SPACE.lg, display: "flex", flexDirection: "column", gap: SPACE.lg }}>

        <div className="hc-card" style={{ padding: SPACE.lg, display: "flex", gap: SPACE.sm, alignItems: "flex-start", borderColor: "var(--danger)" }}>
          <AlertTriangle size={18} color="var(--danger)" style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", lineHeight: 1.5 }}>
            <strong style={{ color: "var(--ink)" }}>Solo per demo/test.</strong> Genera letture e pulizie fittizie
            per popolare rapidamente l'app. Ogni voce resta marcata come dato demo, non compare mai
            nei PDF per le ispezioni ASL, e può essere rimossa in blocco qui sotto in qualsiasi
            momento. Non usarla per produrre registrazioni al posto di controlli reali.
          </div>
        </div>

        {zones.length === 0 ? (
          <EmptyState title="Nessuna zona configurata" message="Configura zone, apparecchiature e mansioni in Anagrafica prima di generare dati demo." />
        ) : (
          <div className="hc-card" style={{ padding: SPACE.lg }}>
            <Field label="Periodo">
              <Select value={days} onChange={(e) => setDays(e.target.value)}>
                {DAYS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </Field>

            {error && (
              <div style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--danger)", fontSize: TYPE.small, marginBottom: SPACE.md }}>
                <AlertTriangle size={14} /> {error}
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: SPACE.md }}>
              <div>
                <PrimaryButton onClick={runTemperature} disabled={!hasEquipment || busy !== null} style={{ width: "100%", justifyContent: "center" }}>
                  <Thermometer size={16} /> {busy === "temperature" ? "Generazione…" : "Genera registro temperature"}
                </PrimaryButton>
                {!hasEquipment && <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginTop: 4 }}>Serve almeno un'apparecchiatura attiva.</div>}
                <ResultNote result={tempResult} />
              </div>

              <div>
                <PrimaryButton onClick={runCleaning} disabled={!hasTasks || busy !== null} style={{ width: "100%", justifyContent: "center" }}>
                  <SprayCan size={16} /> {busy === "pulizie" ? "Generazione…" : "Genera piano di pulizia"}
                </PrimaryButton>
                {!hasTasks && <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginTop: 4 }}>Serve almeno una mansione di pulizia attiva.</div>}
                <ResultNote result={cleanResult} />
              </div>
            </div>
          </div>
        )}

        <div className="hc-card" style={{ padding: SPACE.lg }}>
          <div style={{ fontSize: TYPE.lead, fontWeight: 700, marginBottom: SPACE.sm, display: "flex", alignItems: "center", gap: 8 }}>
            <Sparkles size={17} color="var(--accent)" /> Pulizia dati demo
          </div>
          <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginBottom: SPACE.md }}>
            Elimina tutte le voci marcate come demo generate finora (qualunque data), senza toccare le registrazioni reali.
          </div>
          <SecondaryButton onClick={runDelete} disabled={busy !== null} style={{ width: "100%", justifyContent: "center", color: "var(--danger)", borderColor: "var(--danger)" }}>
            <Trash2 size={15} /> {busy === "elimina" ? "Eliminazione…" : "Rimuovi tutti i dati demo"}
          </SecondaryButton>
          <ResultNote result={deleteResult} />
        </div>
      </div>
    </div>
  );
}

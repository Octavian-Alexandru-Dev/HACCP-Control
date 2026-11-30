// Dati demo (solo admin, solo in ambiente di demo: DEMO_TOOLS in env.js).
// Si apre da Impostazioni → Dati demo (?sezione=demo), non dal menu laterale.
//
// Serve a preparare in pochi minuti un'app "piena" da presentare al
// cliente, identica a quella finale:
//  0. la modalità demo si accende qui (serve per scrivere voci con date
//     passate e per cancellarle, firestore.rules → demoEditing);
//  1. locali e frigoriferi si aggiungono, modificano e tolgono qui stesso
//     (stessi pannelli di Anagrafica), ognuno con il suo range;
//  2. si sceglie il periodo (ultimi N giorni o dal… al…), quante voci fuori
//     norma, e cosa generare: temperature (apparecchi a scelta), pulizie
//     secondo la frequenza di ogni mansione, registri a modulo al ritmo del
//     calendario del piano HACCP (check-list, cotture, abbattimento, olio…
//     e i registri del manuale importato);
//  3. le voci generate sono indistinguibili da quelle inserite a mano, in
//     ogni schermata e nei PDF esportati; si possono rimuovere in blocco.
import React, { useState, useEffect, useMemo } from "react";
import { Sparkles, AlertTriangle, Thermometer, SprayCan, Trash2, ClipboardList, Wand2 } from "lucide-react";
import { TopBar, Field, Select, TextInput, PrimaryButton, SecondaryButton, TYPE, SPACE } from "../../ui/shared";
import { useStaffSession } from "../../staff/staff-shared";
import { saveDemoMode } from "../../staff/staffProfile";
import { subscribeZones } from "../admin/zones";
import { subscribeEquipment, activeEquipment } from "../admin/equipment";
import { subscribeCleaningTasks, activeCleaningTasks } from "../cleaning/cleaningTasks";
import { subscribeModules, isModuleEnabled } from "../settings/settings";
import { usePlanDoc, planLimits, planCustomRegisters } from "../plan/plan";
import { registerById, customRegisterFromPlan } from "../../core/registers";
import { generateDemoTemperatureLogs, generateDemoCleaningLogs, generateDemoRegisterEntries, deleteAllDemoData } from "./demoData";
import { DEMO_BUILTIN_REGISTERS, DEMO_EXCLUDED_REGISTERS, ANOMALY_LEVELS } from "./demoValues";
import { ZonesPanel, EquipmentPanel } from "../admin/Admin.jsx";

const DAYS_OPTIONS = [
  { value: "1", label: "Oggi" },
  { value: "7", label: "Ultimi 7 giorni" },
  { value: "14", label: "Ultimi 14 giorni" },
  { value: "30", label: "Ultimo mese" },
  { value: "90", label: "Ultimi 3 mesi" },
  { value: "custom", label: "Dal… al…" },
];

const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function ResultNote({ result }) {
  if (!result) return null;
  return <div role="status" style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginTop: SPACE.sm }}>{result}</div>;
}

function Checklist({ label, items, selected, onToggle }) {
  return (
    <div role="group" aria-label={label} style={{ display: "flex", flexDirection: "column", marginBottom: SPACE.md }}>
      {items.map((it) => (
        <label key={it.id} className="hc-row" style={{ display: "flex", alignItems: "center", gap: SPACE.sm, minHeight: 44, padding: "0 8px", borderRadius: 8, cursor: "pointer", fontSize: TYPE.body }}>
          <input type="checkbox" checked={selected(it.id)} onChange={() => onToggle(it.id)} style={{ width: 20, height: 20 }} aria-label={it.name} />
          <span style={{ flex: 1 }}>{it.name}</span>
          {it.hint && <span style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>{it.hint}</span>}
        </label>
      ))}
    </div>
  );
}

function Label({ children }) {
  return <div style={{ fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)", marginBottom: 6 }}>{children}</div>;
}

export default function DemoData({ onBack }) {
  const session = useStaffSession();
  const planDoc = usePlanDoc();
  const [zones, setZones] = useState([]);
  const [equipmentList, setEquipmentList] = useState([]);
  const [cleaningTasks, setCleaningTasks] = useState([]);
  const [modules, setModules] = useState({});
  const [demoOn, setDemoOn] = useState(false);
  const [days, setDays] = useState("7");
  const today = isoDay(new Date());
  const [customFrom, setCustomFrom] = useState(() => { const d = new Date(); d.setDate(d.getDate() - 6); return isoDay(d); });
  const [customTo, setCustomTo] = useState(today);
  const [anomalies, setAnomalies] = useState("nessuna");
  const [excluded, setExcluded] = useState([]); // apparecchi esclusi
  const [registerOff, setRegisterOff] = useState([]); // registri esclusi
  const [busy, setBusy] = useState(null);
  const [results, setResults] = useState({});
  const [error, setError] = useState("");

  useEffect(() => subscribeZones(setZones, (err) => console.error("[dati-demo] Errore lettura zone:", err)), []);
  useEffect(() => subscribeEquipment(setEquipmentList, (err) => console.error("[dati-demo] Errore lettura apparecchiature:", err)), []);
  useEffect(() => subscribeCleaningTasks(setCleaningTasks, (err) => console.error("[dati-demo] Errore lettura piano pulizie:", err)), []);
  useEffect(() => subscribeModules(setModules, (err) => console.error("[dati-demo] Errore lettura moduli:", err)), []);
  useEffect(() => { if (session.status === "ready") setDemoOn(session.demoMode); }, [session.status, session.demoMode]);

  const equipmentActive = useMemo(() => activeEquipment(equipmentList), [equipmentList]);
  const selectedEquipment = equipmentActive.filter((e) => !excluded.includes(e.id));
  const tasksActive = useMemo(() => activeCleaningTasks(cleaningTasks), [cleaningTasks]);
  const zoneName = (id) => zones.find((z) => z.id === id)?.name || "—";

  // Registri che si possono generare: quelli predefiniti attivi tra i
  // moduli e quelli del manuale importato.
  const customDefs = useMemo(() => planCustomRegisters(planDoc), [planDoc]);
  const planControls = planDoc?.plan?.controls || [];
  const availableRegisters = useMemo(() => [
    ...DEMO_BUILTIN_REGISTERS.filter((id) => isModuleEnabled(modules, id)).map((id) => registerById(id)),
    ...customDefs.map((def) => customRegisterFromPlan(def)),
  ].filter(Boolean), [modules, customDefs]);
  const selectedRegisters = availableRegisters.filter((r) => !registerOff.includes(r.id));
  const excludedLabels = DEMO_EXCLUDED_REGISTERS.map((id) => registerById(id)?.label).filter(Boolean);

  if (session.status !== "ready") return null;

  const toggleDemo = (next) => {
    setDemoOn(next);
    setError("");
    saveDemoMode(session.user.uid, next).catch((err) => {
      console.error("[dati-demo] Modalità demo non salvata:", err);
      setDemoOn(!next);
      setError("Modalità demo non cambiata. Riprova.");
    });
  };

  const period = () => (days === "custom"
    ? { from: new Date(`${customFrom}T00:00:00`), to: new Date(`${customTo}T23:59:59`) }
    : Number(days));
  const customInvalid = days === "custom" && (!customFrom || !customTo || customFrom > customTo || customTo > today);
  const chance = ANOMALY_LEVELS.find((l) => l.id === anomalies)?.chance || 0;
  const author = { userId: session.user.uid, userName: session.name };
  const setResult = (key, text) => setResults((r) => ({ ...r, [key]: text }));

  const tasks = {
    temperature: async () => {
      const { created, skipped } = await generateDemoTemperatureLogs({
        equipmentList: selectedEquipment, days: period(), ...author, includeOutOfRange: chance > 0, outOfRangeChance: chance,
      });
      setResult("temperature", created === 0
        ? "Nessuna nuova lettura: il periodo scelto è già completo."
        : `Creat${created === 1 ? "a" : "e"} ${plural(created, "lettura", "letture")}${skipped > 0 ? ` (${skipped} già presenti, non duplicate)` : ""}.`);
    },
    pulizie: async () => {
      const { created } = await generateDemoCleaningLogs({ tasks: tasksActive, days: period(), ...author });
      setResult("pulizie", created === 0 ? "Nessun nuovo completamento: il periodo scelto è già completo." : `Creat${created === 1 ? "o" : "i"} ${plural(created, "completamento", "completamenti")}.`);
    },
    registri: async () => {
      const { created, byRegister } = await generateDemoRegisterEntries({
        registers: selectedRegisters, days: period(), limits: planLimits(planDoc), planControls,
        anomalyChance: chance, equipmentNames: equipmentActive.map((e) => e.name), ...author,
      });
      const detail = selectedRegisters.filter((r) => byRegister[r.id]).map((r) => `${r.label} ${byRegister[r.id]}`).join(", ");
      setResult("registri", created === 0 ? "Nessuna nuova voce: il periodo scelto è già completo." : `Creat${created === 1 ? "a" : "e"} ${plural(created, "voce", "voci")} nei registri (${detail}).`);
    },
  };

  const run = async (keys) => {
    setError(""); setBusy(keys.length > 1 ? "tutto" : keys[0]);
    try {
      for (const k of keys) await tasks[k]();
    } catch (err) {
      console.error("[dati-demo] Generazione fallita:", err);
      setError("Generazione non riuscita. Controlla che la modalità demo sia attiva e riprova.");
    } finally {
      setBusy(null);
    }
  };

  const runDelete = async () => {
    if (!window.confirm("Rimuovere tutte le letture, le pulizie e le voci dei registri generate? Quelle inserite a mano restano.")) return;
    setError(""); setBusy("elimina");
    try {
      const { deleted } = await deleteAllDemoData();
      setResults({ elimina: deleted === 0 ? "Nessun dato generato da eliminare." : `Eliminat${deleted === 1 ? "o" : "i"} ${deleted} record demo.` });
    } catch (err) {
      console.error("[dati-demo] Eliminazione dati demo fallita:", err);
      setError("Eliminazione dei dati demo non riuscita. Riprova.");
    } finally {
      setBusy(null);
    }
  };

  const allKeys = [
    selectedEquipment.length > 0 && "temperature",
    tasksActive.length > 0 && "pulizie",
    selectedRegisters.length > 0 && "registri",
  ].filter(Boolean);
  const blocked = busy !== null || !demoOn || customInvalid;

  return (
    <div className="hc-root">
      <TopBar title="Dati demo" onBack={onBack} />
      <div style={{ maxWidth: 760, margin: "0 auto", padding: SPACE.lg, display: "flex", flexDirection: "column", gap: SPACE.lg }}>
        <div className="hc-card" style={{ padding: SPACE.lg, fontSize: TYPE.small, color: "var(--ink-soft)", lineHeight: 1.5 }}>
          <strong style={{ color: "var(--ink)" }}>Solo per demo/test.</strong> Disponibile solo nell'ambiente di demo, mai nel
          progetto del locale. Le voci generate sono identiche a quelle inserite a mano, anche nei PDF esportati.
        </div>

        <section aria-label="Modalità demo" className="hc-card" style={{ padding: SPACE.lg }}>
          <label style={{ display: "flex", alignItems: "center", gap: SPACE.sm, fontSize: TYPE.body, cursor: "pointer", minHeight: 44 }}>
            <input type="checkbox" role="switch" checked={demoOn} onChange={(e) => toggleDemo(e.target.checked)} style={{ width: 22, height: 22 }} />
            Modalità demo attiva
          </label>
          <p style={{ fontSize: TYPE.small, color: "var(--ink-soft)", margin: `${SPACE.xs}px 0 0` }}>
            Serve per generare voci con date passate e per rimuoverle. Attiva: puoi anche modificare e cancellare qualsiasi voce dei
            registri. Spenta: le voci si correggono solo da chi le ha registrate, entro 15 minuti.
          </p>
        </section>

        <section aria-label="Locali e frigoriferi" style={{ display: "flex", flexDirection: "column", gap: SPACE.lg }}>
          <div className="hc-display" style={{ fontSize: TYPE.heading }}>1. Locali e frigoriferi</div>
          <ZonesPanel zones={zones} equipmentList={equipmentList} />
          <EquipmentPanel zones={zones} equipmentList={equipmentList} />
        </section>

        <section aria-label="Generazione" className="hc-card" style={{ padding: SPACE.lg }}>
          <div className="hc-display" style={{ fontSize: TYPE.heading, marginBottom: SPACE.md }}>2. Genera i dati</div>
          <Field label="Periodo">
            <Select value={days} onChange={(e) => setDays(e.target.value)}>
              {DAYS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </Field>
          {days === "custom" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: SPACE.md }}>
              <Field label="Dal"><TextInput type="date" value={customFrom} max={today} onChange={(e) => setCustomFrom(e.target.value)} /></Field>
              <Field label="Al"><TextInput type="date" value={customTo} max={today} onChange={(e) => setCustomTo(e.target.value)} /></Field>
            </div>
          )}
          {customInvalid && <p role="alert" style={{ fontSize: TYPE.small, color: "var(--danger)", marginTop: 0 }}>Scegli un periodo che finisca entro oggi, con la data d'inizio prima di quella di fine.</p>}

          <Field label="Valori fuori norma">
            <Select value={anomalies} onChange={(e) => setAnomalies(e.target.value)}>
              {ANOMALY_LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </Select>
          </Field>
          <p style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginTop: -SPACE.sm }}>
            Nessuna: tutte le letture restano dentro il range di ogni apparecchio e ogni voce è regolare. Altrimenti una parte è fuori
            norma, con la sua azione correttiva, per mostrare come l'app le gestisce.
          </p>

          {!demoOn && (
            <div role="note" style={{ display: "flex", gap: 6, alignItems: "center", fontSize: TYPE.small, marginBottom: SPACE.md }}>
              <AlertTriangle size={14} color="var(--warn, var(--danger))" /> Attiva la modalità demo qui sopra per generare i dati.
            </div>
          )}
          {error && (
            <div role="alert" style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--danger)", fontSize: TYPE.small, marginBottom: SPACE.md }}>
              <AlertTriangle size={14} /> {error}
            </div>
          )}

          <PrimaryButton onClick={() => run(allKeys)} disabled={blocked || allKeys.length === 0} style={{ width: "100%", justifyContent: "center", marginBottom: SPACE.xl }}>
            <Wand2 size={16} /> {busy === "tutto" ? "Generazione…" : "Genera tutto"}
          </PrimaryButton>

          <Label>Temperature: apparecchi da includere</Label>
          {equipmentActive.length === 0 ? (
            <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginBottom: SPACE.md }}>Aggiungi almeno un frigorifero qui sopra.</div>
          ) : (
            <Checklist
              label="Apparecchi da includere"
              items={equipmentActive.map((e) => ({ id: e.id, name: e.name, hint: `${zoneName(e.zoneId)} · ${e.tMin}° / ${e.tMax}°C` }))}
              selected={(id) => !excluded.includes(id)}
              onToggle={(id) => setExcluded((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))}
            />
          )}
          <SecondaryButton onClick={() => run(["temperature"])} disabled={blocked || selectedEquipment.length === 0} style={{ width: "100%", justifyContent: "center" }}>
            <Thermometer size={16} /> {busy === "temperature" ? "Generazione…" : `Genera registro temperature (${plural(selectedEquipment.length, "apparecchio", "apparecchi")})`}
          </SecondaryButton>
          <ResultNote result={results.temperature} />

          <div style={{ height: SPACE.lg }} />
          <SecondaryButton onClick={() => run(["pulizie"])} disabled={blocked || tasksActive.length === 0} style={{ width: "100%", justifyContent: "center" }}>
            <SprayCan size={16} /> {busy === "pulizie" ? "Generazione…" : "Genera piano di pulizia"}
          </SecondaryButton>
          {tasksActive.length === 0 && <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginTop: 4 }}>Serve almeno una mansione di pulizia attiva (Anagrafica).</div>}
          <ResultNote result={results.pulizie} />

          <div style={{ height: SPACE.lg }} />
          <Label>Registri da compilare</Label>
          <Checklist
            label="Registri da compilare"
            items={availableRegisters.map((r) => {
              const control = planControls.find((c) => c.register === r.id);
              return { id: r.id, name: r.label, hint: control ? "come il piano HACCP" : null };
            })}
            selected={(id) => !registerOff.includes(id)}
            onToggle={(id) => setRegisterOff((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))}
          />
          <p style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginTop: -SPACE.sm }}>
            Ogni registro segue il calendario del piano HACCP importato, se lo prevede; altrimenti un ritmo realistico. Restano da
            registrare a mano: {excludedLabels.join(", ")} (creano lotti o non hanno senso inventati).
          </p>
          <SecondaryButton onClick={() => run(["registri"])} disabled={blocked || selectedRegisters.length === 0} style={{ width: "100%", justifyContent: "center" }}>
            <ClipboardList size={16} /> {busy === "registri" ? "Generazione…" : `Genera registri (${selectedRegisters.length})`}
          </SecondaryButton>
          <ResultNote result={results.registri} />
        </section>

        <section aria-label="Rimozione" className="hc-card" style={{ padding: SPACE.lg }}>
          <div className="hc-display" style={{ fontSize: TYPE.heading, marginBottom: SPACE.sm, display: "flex", alignItems: "center", gap: 8 }}>
            <Sparkles size={17} color="var(--accent)" /> 3. Ripulisci
          </div>
          <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginBottom: SPACE.md }}>
            Elimina tutte le letture, le pulizie e le voci dei registri generate finora (qualunque data). Quelle inserite a mano restano.
          </div>
          <SecondaryButton onClick={runDelete} disabled={busy !== null || !demoOn} style={{ width: "100%", justifyContent: "center", color: "var(--danger)", borderColor: "var(--danger)" }}>
            <Trash2 size={15} /> {busy === "elimina" ? "Eliminazione…" : "Rimuovi tutti i dati demo"}
          </SecondaryButton>
          <ResultNote result={results.elimina} />
        </section>
      </div>
    </div>
  );
}


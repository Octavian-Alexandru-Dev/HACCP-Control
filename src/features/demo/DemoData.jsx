// Dati demo (solo admin, solo in ambiente di demo: DEMO_TOOLS in env.js).
//
// Serve a preparare in pochi minuti un'app "piena" da presentare al
// cliente, identica a quella finale:
//  1. locali e frigoriferi si aggiungono, modificano e tolgono qui stesso
//     (stessi pannelli di Anagrafica), ognuno con il suo range;
//  2. si scelgono gli apparecchi e il periodo, e si generano letture
//     sempre dentro il range di ciascun apparecchio (i fuori range, con
//     azione correttiva, solo se richiesti esplicitamente) e le pulizie
//     secondo la frequenza di ogni mansione;
//  3. le voci generate sono indistinguibili da quelle inserite a mano, in
//     ogni schermata e nei PDF esportati; si possono rimuovere in blocco.
import React, { useState, useEffect, useMemo } from "react";
import { Sparkles, AlertTriangle, Thermometer, SprayCan, Trash2 } from "lucide-react";
import { TopBar, Field, Select, PrimaryButton, SecondaryButton, TYPE, SPACE } from "../../ui/shared";
import { useStaffSession } from "../../staff/staff-shared";
import { subscribeZones } from "../admin/zones";
import { subscribeEquipment, activeEquipment } from "../admin/equipment";
import { subscribeCleaningTasks, activeCleaningTasks } from "../cleaning/cleaningTasks";
import { generateDemoTemperatureLogs, generateDemoCleaningLogs, deleteAllDemoData } from "./demoData";
import { ZonesPanel, EquipmentPanel } from "../admin/Admin.jsx";

const DAYS_OPTIONS = [
  { value: "1", label: "Oggi" },
  { value: "7", label: "Ultimi 7 giorni" },
  { value: "14", label: "Ultimi 14 giorni" },
  { value: "30", label: "Ultimo mese" },
  { value: "90", label: "Ultimi 3 mesi" },
];

function ResultNote({ result }) {
  if (!result) return null;
  return <div role="status" style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginTop: SPACE.sm }}>{result}</div>;
}

export default function DemoData({ onBack, embedded = false }) {
  const session = useStaffSession();
  const [zones, setZones] = useState([]);
  const [equipmentList, setEquipmentList] = useState([]);
  const [cleaningTasks, setCleaningTasks] = useState([]);
  const [days, setDays] = useState("7");
  const [excluded, setExcluded] = useState([]); // id degli apparecchi esclusi dalla generazione
  const [includeOutOfRange, setIncludeOutOfRange] = useState(false);
  const [busy, setBusy] = useState(null); // "temperature" | "pulizie" | "elimina" | null
  const [tempResult, setTempResult] = useState("");
  const [cleanResult, setCleanResult] = useState("");
  const [deleteResult, setDeleteResult] = useState("");
  const [error, setError] = useState("");

  useEffect(() => subscribeZones(setZones, (err) => console.error("[dati-demo] Errore lettura zone:", err)), []);
  useEffect(() => subscribeEquipment(setEquipmentList, (err) => console.error("[dati-demo] Errore lettura apparecchiature:", err)), []);
  useEffect(() => subscribeCleaningTasks(setCleaningTasks, (err) => console.error("[dati-demo] Errore lettura piano pulizie:", err)), []);

  const equipmentActive = useMemo(() => activeEquipment(equipmentList), [equipmentList]);
  const selectedEquipment = equipmentActive.filter((e) => !excluded.includes(e.id));
  const tasksActive = useMemo(() => activeCleaningTasks(cleaningTasks), [cleaningTasks]);
  const zoneName = (id) => zones.find((z) => z.id === id)?.name || "—";

  if (session.status !== "ready") return null;

  const toggleEquipment = (id) => setExcluded((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const runTemperature = async () => {
    setError(""); setTempResult(""); setBusy("temperature");
    try {
      const { created, skipped } = await generateDemoTemperatureLogs({
        equipmentList: selectedEquipment, days: Number(days), userId: session.user.uid, userName: session.name, includeOutOfRange,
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
    if (!window.confirm("Rimuovere tutte le letture e le pulizie generate? Quelle inserite a mano restano.")) return;
    setError(""); setDeleteResult(""); setBusy("elimina");
    try {
      const { deleted } = await deleteAllDemoData();
      setDeleteResult(deleted === 0 ? "Nessun dato generato da eliminare." : `Eliminat${deleted === 1 ? "o" : "i"} ${deleted} record demo.`);
      setTempResult(""); setCleanResult("");
    } catch (err) {
      console.error("[dati-demo] Eliminazione dati demo fallita:", err);
      setError("Eliminazione dei dati demo non riuscita. Riprova.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={embedded ? undefined : "hc-root"}>
      {!embedded && <TopBar title="Dati demo" onBack={onBack} />}
      <div style={embedded ? { display: "flex", flexDirection: "column", gap: SPACE.lg } : { maxWidth: 760, margin: "0 auto", padding: SPACE.lg, display: "flex", flexDirection: "column", gap: SPACE.lg }}>
        <div className="hc-card" style={{ padding: SPACE.lg, fontSize: TYPE.small, color: "var(--ink-soft)", lineHeight: 1.5 }}>
          <strong style={{ color: "var(--ink)" }}>Solo per demo/test.</strong> Disponibile solo nell'ambiente di demo, mai nel
          progetto del locale. Le voci generate sono identiche a quelle inserite a mano, anche nei PDF esportati.
        </div>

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

          <div style={{ fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)", marginBottom: 6 }}>
            Apparecchi da includere
          </div>
          {equipmentActive.length === 0 ? (
            <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginBottom: SPACE.md }}>Aggiungi almeno un frigorifero qui sopra.</div>
          ) : (
            <div role="group" aria-label="Apparecchi da includere" style={{ display: "flex", flexDirection: "column", marginBottom: SPACE.md }}>
              {equipmentActive.map((e) => (
                <label key={e.id} className="hc-row" style={{ display: "flex", alignItems: "center", gap: SPACE.sm, minHeight: 44, padding: "0 8px", borderRadius: 8, cursor: "pointer", fontSize: TYPE.body }}>
                  <input type="checkbox" checked={!excluded.includes(e.id)} onChange={() => toggleEquipment(e.id)} style={{ width: 20, height: 20 }} aria-label={e.name} />
                  <span style={{ flex: 1 }}>{e.name}</span>
                  <span style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>{zoneName(e.zoneId)} · {e.tMin}° / {e.tMax}°C</span>
                </label>
              ))}
            </div>
          )}

          <label style={{ display: "flex", alignItems: "flex-start", gap: SPACE.sm, fontSize: TYPE.body, cursor: "pointer", marginBottom: SPACE.lg }}>
            <input type="checkbox" checked={includeOutOfRange} onChange={(e) => setIncludeOutOfRange(e.target.checked)} style={{ width: 20, height: 20, marginTop: 1 }} />
            <span>
              Includi qualche valore fuori range
              <span style={{ display: "block", fontSize: TYPE.small, color: "var(--ink-soft)" }}>
                Spento: tutte le letture restano dentro il range di ogni apparecchio. Acceso: circa 1 su 12 è fuori range, con la sua azione correttiva.
              </span>
            </span>
          </label>

          {error && (
            <div role="alert" style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--danger)", fontSize: TYPE.small, marginBottom: SPACE.md }}>
              <AlertTriangle size={14} /> {error}
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: SPACE.md }}>
            <div>
              <PrimaryButton onClick={runTemperature} disabled={selectedEquipment.length === 0 || busy !== null} style={{ width: "100%", justifyContent: "center" }}>
                <Thermometer size={16} /> {busy === "temperature" ? "Generazione…" : `Genera registro temperature (${selectedEquipment.length} ${selectedEquipment.length === 1 ? "apparecchio" : "apparecchi"})`}
              </PrimaryButton>
              <ResultNote result={tempResult} />
            </div>
            <div>
              <PrimaryButton onClick={runCleaning} disabled={tasksActive.length === 0 || busy !== null} style={{ width: "100%", justifyContent: "center" }}>
                <SprayCan size={16} /> {busy === "pulizie" ? "Generazione…" : "Genera piano di pulizia"}
              </PrimaryButton>
              {tasksActive.length === 0 && <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginTop: 4 }}>Serve almeno una mansione di pulizia attiva (Anagrafica).</div>}
              <ResultNote result={cleanResult} />
            </div>
          </div>
        </section>

        <section aria-label="Rimozione" className="hc-card" style={{ padding: SPACE.lg }}>
          <div className="hc-display" style={{ fontSize: TYPE.heading, marginBottom: SPACE.sm, display: "flex", alignItems: "center", gap: 8 }}>
            <Sparkles size={17} color="var(--accent)" /> 3. Ripulisci
          </div>
          <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginBottom: SPACE.md }}>
            Elimina tutte le letture e le pulizie generate finora (qualunque data). Quelle inserite a mano restano.
          </div>
          <SecondaryButton onClick={runDelete} disabled={busy !== null} style={{ width: "100%", justifyContent: "center", color: "var(--danger)", borderColor: "var(--danger)" }}>
            <Trash2 size={15} /> {busy === "elimina" ? "Eliminazione…" : "Rimuovi tutti i dati demo"}
          </SecondaryButton>
          <ResultNote result={deleteResult} />
        </section>
      </div>
    </div>
  );
}

// Anteprima dello scontrino "Stato dei registri HACCP" che stampa la cassa
// del menù: stessi dati e stessa impaginazione (core/statusReport.js), la
// mucca con l'espressione che corrisponde allo stato. Dati reali: adesso,
// oppure come uscirà alla stampa di domani (o di un altro giorno) se fino
// ad allora non si registra altro.
import React, { useEffect, useMemo, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../../firebase/firebase-db";
import { TopBar, TYPE, SPACE, Chip, TextInput } from "../../ui/shared";
import { subscribeEquipment } from "../admin/equipment";
import { subscribeCleaningTasks } from "../cleaning/cleaningTasks";
import { subscribeTodayLogs } from "../temperature/temperatureLogs";
import { subscribeTodayCleaningLogs } from "../cleaning/cleaningLogs";
import { subscribeEntriesSince, subscribeOpenNonConformities } from "../registers/registerEntries";
import { effectiveControls } from "../../core/schedule";
import { allRegisters } from "../../core/registers";
import { planCustomRegisters } from "../plan/plan";
import { reportWindowStart, buildStatusReport, buildStatusReceipt } from "../../core/statusReport.js";
import ReceiptPaper from "./ReceiptPaper.jsx";

// Ora della stampa automatica: è un'impostazione del menù
// (config/haccpPrint, Menù › Impostazioni › Stampa stato HACCP). Se non si
// legge (account non del menù), quella di base.
const DEFAULT_PRINT_TIME = "11:30";
function usePrintTime() {
  const [time, setTime] = useState(DEFAULT_PRINT_TIME);
  useEffect(() => {
    let alive = true;
    getDoc(doc(db, "config", "haccpPrint"))
      .then((snap) => { const t = snap.exists() ? snap.data().time : null; if (alive && /^([01]\d|2[0-3]):[0-5]\d$/.test(t || "")) setTime(t); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  return time;
}

const WEEKDAYS = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function tomorrowIso() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return isoDay(d);
}

function useStatusReport({ planDoc, modules, at }) {
  const [equipment, setEquipment] = useState([]);
  const [cleaningTasks, setCleaningTasks] = useState([]);
  const [tempLogs, setTempLogs] = useState(null);
  const [cleaningLogs, setCleaningLogs] = useState([]);
  const [entries, setEntries] = useState([]);
  const [openNc, setOpenNc] = useState([]);
  const windowStart = useMemo(() => reportWindowStart(new Date()), []);
  const log = (what) => (err) => console.error(`[scontrino] Errore ${what}:`, err);

  useEffect(() => subscribeEquipment(setEquipment, log("apparecchi")), []);
  useEffect(() => subscribeCleaningTasks(setCleaningTasks, log("pulizie")), []);
  useEffect(() => subscribeTodayLogs(windowStart, setTempLogs, log("temperature")), [windowStart]);
  useEffect(() => subscribeTodayCleaningLogs(windowStart, setCleaningLogs, log("storico pulizie")), [windowStart]);
  useEffect(() => subscribeEntriesSince(windowStart, setEntries, log("registri")), [windowStart]);
  useEffect(() => subscribeOpenNonConformities(setOpenNc, log("non conformità")), []);

  return useMemo(() => {
    if (tempLogs === null) return null;
    const customDefs = planCustomRegisters(planDoc);
    const customLabels = Object.fromEntries(allRegisters(customDefs).map((r) => [r.id, r.label]));
    const { controls } = effectiveControls(planDoc, cleaningTasks);
    const enabled = controls.filter((c) => ["temperature", "pulizie"].includes(c.register) || modules?.[c.register] !== false);
    return buildStatusReport({ controls: enabled, equipment, tempLogs, cleaningLogs, entries, openNc, customLabels, now: at || new Date() });
  }, [planDoc, modules, equipment, cleaningTasks, tempLogs, cleaningLogs, entries, openNc, at]);
}

export default function ReceiptPreview({ planDoc, modules, onBack }) {
  const printTime = usePrintTime();
  const [day, setDay] = useState(""); // "" = adesso, altrimenti AAAA-MM-GG
  const at = useMemo(() => (day ? new Date(`${day}T${printTime}:00`) : null), [day, printTime]);
  const report = useStatusReport({ planDoc, modules, at });
  const tomorrow = tomorrowIso();
  const establishment = planDoc?.plan?.establishment?.name || "";
  const lines = useMemo(
    () => (report ? buildStatusReceipt(report, { establishment, appUrl: window.location.host }) : null),
    [report, establishment],
  );

  return (
    <div className="hc-root">
      <TopBar title="Scontrino stato HACCP" onBack={onBack} />
      <main style={{ maxWidth: 760, margin: "0 auto", padding: SPACE.lg, display: "flex", flexDirection: "column", gap: SPACE.lg }}>
        <p style={{ margin: 0, fontSize: TYPE.body, color: "var(--ink-soft)" }}>
          Anteprima dello scontrino che stampa la cassa del menù: carta da 80 mm, 42 colonne, solo nero.
          La mucca è felice se è tutto compilato, triste se negli ultimi 7 giorni manca qualcosa o c'è una non conformità aperta,
          disperata se un registro giornaliero non ha voci da più di 7 giorni.
        </p>
        <div role="group" aria-label="Scontrino di" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: SPACE.xs }}>
          <Chip selected={!day} onClick={() => setDay("")}>Adesso</Chip>
          <Chip selected={day === tomorrow} onClick={() => setDay(tomorrow)}>{`Domani alle ${printTime}`}</Chip>
          <label style={{ display: "flex", alignItems: "center", gap: SPACE.xs, fontSize: TYPE.small, color: "var(--ink-soft)" }}>
            Altro giorno
            <TextInput type="date" aria-label="Altro giorno" min={tomorrow} value={day && day !== tomorrow ? day : ""}
              onChange={(e) => setDay(e.target.value)} style={{ width: "auto", minHeight: 40 }} />
          </label>
        </div>
        <p data-testid="receipt-when" style={{ margin: 0, fontSize: TYPE.small, color: "var(--ink-soft)" }}>
          {at
            ? `Come uscirà ${WEEKDAYS[at.getDay()]} ${at.getDate()}/${at.getMonth() + 1} alle ${printTime} con i dati registrati fino ad adesso: quello che si registra prima di quell'ora cambierà lo scontrino vero.`
            : "Con i dati di adesso, come uscirebbe con «Stampa ora» dalla cassa."}
        </p>
        {lines ? <ReceiptPaper lines={lines} /> : <div style={{ fontSize: TYPE.body, color: "var(--ink-soft)" }}>Caricamento dei registri…</div>}
      </main>
    </div>
  );
}

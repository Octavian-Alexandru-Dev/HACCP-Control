// Anteprima dello scontrino "Stato dei registri HACCP" che stampa la cassa
// del menù: stessi dati e stessa impaginazione (core/statusReport.js), la
// mucca con l'espressione che corrisponde allo stato. Dati reali di oggi.
import React, { useEffect, useMemo, useState } from "react";
import { TopBar, TYPE, SPACE } from "../../ui/shared";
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

function useStatusReport({ planDoc, modules }) {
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
    return buildStatusReport({ controls: enabled, equipment, tempLogs, cleaningLogs, entries, openNc, customLabels });
  }, [planDoc, modules, equipment, cleaningTasks, tempLogs, cleaningLogs, entries, openNc]);
}

export default function ReceiptPreview({ planDoc, modules, onBack }) {
  const report = useStatusReport({ planDoc, modules });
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
          Anteprima dello scontrino che stampa la cassa del menù, con i dati di adesso: carta da 80 mm, 42 colonne, solo nero.
          La mucca è felice se è tutto compilato, triste se negli ultimi 7 giorni manca qualcosa o c'è una non conformità aperta,
          disperata se un registro giornaliero non ha voci da più di 7 giorni.
        </p>
        {lines ? <ReceiptPaper lines={lines} /> : <div style={{ fontSize: TYPE.body, color: "var(--ink-soft)" }}>Caricamento dei registri…</div>}
      </main>
    </div>
  );
}

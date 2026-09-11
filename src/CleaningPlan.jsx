// Piano di pulizia — assistente per il personale, non un sorvegliante.
//
// Per esplicita richiesta: questa vista aiuta a compilare velocemente (info
// operative a portata di tocco, un tap per segnare fatto) e non deve mai far
// sentire l'operatore sotto pressione. Per questo, di proposito, NON esiste
// qui il concetto di mansione "in ritardo" o "saltata": l'assenza di una
// spunta non viene mai segnalata, contata o colorata di rosso. Lo storico
// mostra solo cosa è stato fatto, mai cosa non lo è stato.
import React, { useState, useEffect, useMemo } from "react";
import { Check, SprayCan, Droplets, Shield, Clock } from "lucide-react";
import { TopBar, EmptyState, formatTime, TYPE, SPACE } from "./shared";
import { useStaffSession } from "./staff-shared";
import { subscribeZones } from "./zones";
import { subscribeCleaningTasks, activeCleaningTasks } from "./cleaningTasks";
import { subscribeTodayCleaningLogs, recordCleaningCompletion } from "./cleaningLogs";
import { startOfDay } from "./temperatureLogs";

function InfoChip({ icon: Icon, children }) {
  if (!children) return null;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: TYPE.tiny, color: "var(--ink-soft)", background: "var(--bg-alt)", padding: "3px 8px", borderRadius: 12 }}>
      <Icon size={11} /> {children}
    </span>
  );
}

function CleaningTaskCard({ task, logsForTask, userId, userName }) {
  const [saving, setSaving] = useState(false);

  const markDone = async () => {
    setSaving(true);
    try {
      await recordCleaningCompletion({ taskId: task.id, taskName: task.name, zoneId: task.zoneId, userId, userName });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="hc-card hc-fade-in" style={{ padding: SPACE.lg, marginBottom: SPACE.md }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: SPACE.md }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: TYPE.body, marginBottom: 6 }}>{task.name}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <InfoChip icon={Droplets}>{task.product}</InfoChip>
            <InfoChip icon={Clock}>{task.dwellTime}</InfoChip>
            <InfoChip icon={Shield}>{task.ppe}</InfoChip>
          </div>
        </div>
        <button
          onClick={markDone}
          disabled={saving}
          className="hc-btn"
          style={{
            flexShrink: 0, display: "flex", alignItems: "center", gap: 6, padding: "10px 16px",
            border: "none", borderRadius: 8, fontSize: TYPE.small, fontWeight: 700, cursor: "pointer",
            background: "var(--accent)", color: "#fff",
          }}
        >
          <Check size={15} /> Fatto
        </button>
      </div>

      {logsForTask.length > 0 && (
        <div style={{ marginTop: SPACE.sm, paddingTop: SPACE.sm, borderTop: "1px solid var(--line)", display: "flex", flexDirection: "column", gap: 3 }}>
          {logsForTask.map((log) => (
            <div key={log.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: TYPE.tiny, color: "var(--ink-soft)" }}>
              <Check size={11} color="var(--accent)" /> {formatTime(log.createdAt)} · {log.userName}
              {log.source === "demo" && <span style={{ opacity: 0.7 }}> · demo</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CleaningPlan({ onBack }) {
  const session = useStaffSession();
  const [zones, setZones] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [todayLogs, setTodayLogs] = useState([]);
  const [selectedZoneId, setSelectedZoneId] = useState("all");

  useEffect(() => subscribeZones(setZones, (err) => console.error("[pulizie] Errore lettura zone:", err)), []);
  useEffect(() => subscribeCleaningTasks(setTasks, (err) => console.error("[pulizie] Errore lettura piano:", err)), []);
  useEffect(() => subscribeTodayCleaningLogs(startOfDay(new Date()), setTodayLogs, (err) => console.error("[pulizie] Errore lettura storico:", err)), []);

  const visibleTasks = useMemo(() => {
    const active = activeCleaningTasks(tasks);
    return selectedZoneId === "all" ? active : active.filter((t) => t.zoneId === selectedZoneId);
  }, [tasks, selectedZoneId]);

  const logsByTask = useMemo(() => {
    const map = new Map();
    for (const log of todayLogs) {
      if (!map.has(log.taskId)) map.set(log.taskId, []);
      map.get(log.taskId).push(log);
    }
    return map;
  }, [todayLogs]);

  if (session.status !== "ready") return null;

  return (
    <div className="hc-root">
      <TopBar title="Piano di pulizia" onBack={onBack} />
      <div style={{ maxWidth: 640, margin: "0 auto", padding: SPACE.lg }}>
        {tasks.length === 0 ? (
          <EmptyState icon={SprayCan} title="Nessuna mansione configurata" message="Chiedi all'amministratore di aggiungerle in Anagrafica." />
        ) : (
          <>
            <div style={{ display: "flex", gap: SPACE.xs, overflowX: "auto", marginBottom: SPACE.lg, paddingBottom: 2 }}>
              <button
                onClick={() => setSelectedZoneId("all")}
                className="hc-btn"
                style={{
                  flexShrink: 0, padding: "8px 14px", borderRadius: 20, fontSize: TYPE.small, fontWeight: 600, cursor: "pointer",
                  border: `1px solid ${selectedZoneId === "all" ? "var(--primary)" : "var(--line)"}`,
                  background: selectedZoneId === "all" ? "var(--primary)" : "var(--card)",
                  color: selectedZoneId === "all" ? "var(--primary-ink)" : "var(--ink)",
                }}
              >
                Tutte
              </button>
              {zones.map((z) => (
                <button
                  key={z.id}
                  onClick={() => setSelectedZoneId(z.id)}
                  className="hc-btn"
                  style={{
                    flexShrink: 0, padding: "8px 14px", borderRadius: 20, fontSize: TYPE.small, fontWeight: 600, cursor: "pointer",
                    border: `1px solid ${z.id === selectedZoneId ? "var(--primary)" : "var(--line)"}`,
                    background: z.id === selectedZoneId ? "var(--primary)" : "var(--card)",
                    color: z.id === selectedZoneId ? "var(--primary-ink)" : "var(--ink)",
                  }}
                >
                  {z.name}
                </button>
              ))}
            </div>

            {visibleTasks.length === 0 ? (
              <EmptyState title="Nessuna mansione in questa zona" />
            ) : (
              visibleTasks.map((task) => (
                <CleaningTaskCard
                  key={task.id}
                  task={task}
                  logsForTask={logsByTask.get(task.id) || []}
                  userId={session.user.uid}
                  userName={session.name}
                />
              ))
            )}
          </>
        )}
      </div>
    </div>
  );
}

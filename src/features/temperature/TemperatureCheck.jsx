// Registro temperature — vista da tablet per il controllo giornaliero.
//
// Comportamento "fuori range" concordato: il valore non viene MAI rifiutato.
// Se cade fuori dal range dell'apparecchio, il modulo chiede una nota di
// azione correttiva prima di poter salvare (blocco soft): una volta
// inserita, il valore fuori range e la nota vengono salvati insieme, non
// uno al posto dell'altro. Il registro serve a intercettare i problemi, non
// a nasconderli.
import React, { useState, useEffect, useMemo } from "react";
import { AlertTriangle, Check, Thermometer, CloudOff, Pencil } from "lucide-react";
import {
  TopBar, TextInput, TextArea, PrimaryButton, EmptyState,
  formatTime, formatTemperature, measuredAt, toDate, TYPE, SPACE,
} from "../../ui/shared";
import { useStaffSession } from "../../staff/staff-shared";
import { subscribeZones } from "../admin/zones";
import { subscribeEquipment, activeEquipment, equipmentByZone, isOutOfRange } from "../admin/equipment";
import { slotForTime, columnForLog } from "../../core/temperatureGrid.js";
import {
  subscribeTodayLogs, recordTemperatureLog, TIME_SLOTS, startOfDay, canCorrect, correctTemperatureLog,
} from "./temperatureLogs";
import { useDemoTools } from "../../app/installMode";

// Le fasce sono le colonne del report (Ore 10/13/18/21): si propone la più
// vicina all'ora attuale, senza impedire all'operatore di sceglierne
// un'altra (es. il controllo delle 18 fatto alle 19:40 resta "Ore 18:00",
// anche nel PDF).
const suggestedSlot = () => slotForTime(new Date());

// Una lettura salvata. Si corregge (valore e nota) solo dall'autore entro
// 15 minuti dalla ricezione, o sempre in modalità demo: il permesso vero lo
// danno le regole (firestore.rules), qui si decide solo se mostrare il
// pulsante. La correzione resta scritta sotto la lettura, con il valore
// originale, chi e quando: il registro è un elemento probatorio.
function ReadingLine({ log, equipment, userId, userName, demoMode, now }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(log.value).replace(".", ","));
  const [note, setNote] = useState(log.correctiveNote || "");
  const [error, setError] = useState("");
  const numeric = parseFloat(value.replace(",", "."));
  const valid = value.trim() !== "" && Number.isFinite(numeric);
  const out = valid && isOutOfRange(numeric, equipment);
  const correctable = canCorrect(log, { uid: userId, demoMode, now });

  const save = (e) => {
    e.preventDefault();
    if (!valid || (out && !note.trim())) return;
    setError("");
    correctTemperatureLog(log, { value: numeric, outOfRange: out, correctiveNote: note, userId, userName })
      .catch((err) => {
        console.error("[temperature] Correzione non riuscita:", err);
        setError(err?.code === "permission-denied"
          ? "Correzione non consentita: si può correggere solo una propria lettura, entro 15 minuti."
          : "Correzione non riuscita. Riprova.");
      });
    setEditing(false);
  };

  return (
    <div data-testid="reading-line" style={{ fontSize: TYPE.small }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: SPACE.xs, color: log.outOfRange ? "var(--danger)" : "var(--ink-soft)" }}>
        {log.outOfRange ? <AlertTriangle size={13} style={{ marginTop: 2, flexShrink: 0 }} /> : <Check size={13} style={{ marginTop: 2, flexShrink: 0 }} />}
        {log.pending && <CloudOff size={13} style={{ marginTop: 2, flexShrink: 0 }} aria-hidden="true" />}
        <span style={{ flex: 1 }}>
          {formatTemperature(log.value)} · {formatTime(measuredAt(log))} · {log.userName}
          {log.correctiveNote && <span style={{ fontStyle: "italic" }}> · Nota: {log.correctiveNote}</span>}
          {log.pending && <span data-testid="pending-sync"> · in attesa di invio</span>}
          {log.editedAt && (
            <span data-testid="reading-corrected" style={{ display: "block", color: "var(--ink-soft)" }}>
              Corretta da {log.editedByName} alle {formatTime(toDate(log.editedAt))}
              {log.original && <> · prima: {formatTemperature(log.original.value)}</>}
            </span>
          )}
        </span>
        {correctable && !editing && (
          <button type="button" className="hc-btn" onClick={() => { setValue(String(log.value).replace(".", ",")); setNote(log.correctiveNote || ""); setEditing(true); }} aria-label={`Correggi la lettura ${formatTemperature(log.value)}`}
            style={{ border: "none", background: "transparent", color: "var(--accent)", fontWeight: 600, cursor: "pointer", fontSize: TYPE.small, padding: "0 4px", minHeight: 32 }}>
            <Pencil size={13} /> Correggi
          </button>
        )}
      </div>
      {editing && (
        <form onSubmit={save} aria-label="Correzione della lettura" style={{ display: "flex", flexDirection: "column", gap: SPACE.xs, margin: `${SPACE.xs}px 0 ${SPACE.sm}px 19px` }}>
          <div style={{ display: "flex", gap: SPACE.sm, flexWrap: "wrap", alignItems: "center" }}>
            <TextInput inputMode="decimal" aria-label="Valore corretto" value={value} onChange={(e) => setValue(e.target.value)} style={{ flex: "0 1 120px" }} />
            <PrimaryButton type="submit" disabled={!valid || (out && !note.trim())}>Salva correzione</PrimaryButton>
            <button type="button" className="hc-btn" onClick={() => setEditing(false)} style={{ border: "none", background: "transparent", color: "var(--ink-soft)", cursor: "pointer", minHeight: 40 }}>Annulla</button>
          </div>
          {out && (
            <TextArea rows={2} aria-label="Azione correttiva" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Valore fuori range: descrivi l'azione correttiva" />
          )}
          {!demoMode && <span style={{ color: "var(--ink-soft)" }}>La correzione resta visibile nel registro, con il valore di prima.</span>}
        </form>
      )}
      {error && <div role="alert" style={{ color: "var(--danger)", marginTop: 2 }}>{error}</div>}
    </div>
  );
}

function TemperatureEntryCard({ equipment, slot, todayLogsForEquipment, userId, userName, demoMode, now }) {
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const column = columnForLog({ slot });
  const slotLogs = todayLogsForEquipment.filter((l) => columnForLog(l, toDate(measuredAt(l))) === column);
  const numericValue = parseFloat(String(value).replace(",", "."));
  const hasValue = value.trim() !== "" && Number.isFinite(numericValue);
  const wouldBeOutOfRange = hasValue && isOutOfRange(numericValue, equipment);
  const canSave = hasValue && (!wouldBeOutOfRange || note.trim().length > 0);

  // Il salvataggio non aspetta il server: la lettura va subito nella cache
  // locale (anche offline) e il campo si svuota; l'invio parte da solo al
  // ritorno della rete (SyncBanner). Un errore vero viene comunque mostrato.
  const submit = (e) => {
    e.preventDefault();
    if (!canSave) return;
    setError("");
    recordTemperatureLog({
        equipmentId: equipment.id,
        zoneId: equipment.zoneId,
        value: numericValue,
        slot,
        outOfRange: wouldBeOutOfRange,
        correctiveNote: note,
        userId,
        userName,
    }).catch((err) => {
      console.error("[temperature] Salvataggio non riuscito:", err);
      setError("Salvataggio non riuscito. Riprova.");
    });
    setValue("");
    setNote("");
  };

  return (
    <div className="hc-card hc-fade-in" style={{ padding: SPACE.lg, marginBottom: SPACE.md }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: SPACE.sm }}>
        <span style={{ fontWeight: 700, fontSize: TYPE.body }}>{equipment.name}</span>
        <span style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>{equipment.tMin}° / {equipment.tMax}°C</span>
      </div>

      {slotLogs.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: SPACE.md }}>
          {slotLogs.map((log) => (
            <ReadingLine key={log.id} log={log} equipment={equipment} userId={userId} userName={userName} demoMode={demoMode} now={now} />
          ))}
        </div>
      )}

      <form onSubmit={submit} style={{ display: "flex", gap: SPACE.sm, alignItems: "center", flexWrap: "wrap" }}>
        <TextInput
          inputMode="decimal"
          placeholder="°C"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          style={{ flex: "0 1 120px" }}
        />
        <PrimaryButton type="submit" disabled={!canSave}>
          <Thermometer size={15} /> Registra
        </PrimaryButton>
      </form>

      {error && <div role="alert" style={{ color: "var(--danger)", fontSize: TYPE.small, marginTop: SPACE.sm }}>{error}</div>}
      {wouldBeOutOfRange && (
        <div style={{ marginTop: SPACE.sm }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--danger)", fontSize: TYPE.small, marginBottom: 6 }}>
            <AlertTriangle size={14} /> Valore fuori range: descrivi l'azione correttiva per registrarlo.
          </div>
          <TextArea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Es. Prodotto spostato in cella di riserva, tecnico avvisato"
            style={{ width: "100%" }}
          />
        </div>
      )}
    </div>
  );
}

// `initialSlot`: fascia scelta dalla dashboard (riga "Apertura"/"Chiusura"
// del calendario dei controlli); altrimenti quella suggerita dall'ora.
export default function TemperatureCheck({ onBack, initialSlot = null }) {
  const session = useStaffSession();
  const demoTools = useDemoTools(session.status === "ready");
  const [zones, setZones] = useState([]);
  const [equipmentList, setEquipmentList] = useState([]);
  const [todayLogs, setTodayLogs] = useState([]);
  const [selectedZoneId, setSelectedZoneId] = useState(null);
  const [slot, setSlot] = useState(() => initialSlot || suggestedSlot());
  // Orologio per far sparire "Correggi" allo scadere dei 15 minuti.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => subscribeZones(setZones, (err) => console.error("[temperature] Errore lettura zone:", err)), []);
  useEffect(() => subscribeEquipment(setEquipmentList, (err) => console.error("[temperature] Errore lettura apparecchiature:", err)), []);
  useEffect(() => subscribeTodayLogs(startOfDay(new Date()), setTodayLogs, (err) => console.error("[temperature] Errore lettura registro:", err)), []);

  useEffect(() => {
    if (!selectedZoneId && zones.length > 0) setSelectedZoneId(zones[0].id);
  }, [zones, selectedZoneId]);

  const equipmentInZone = useMemo(
    () => activeEquipment(equipmentByZone(equipmentList, selectedZoneId)),
    [equipmentList, selectedZoneId]
  );

  const logsByEquipment = useMemo(() => {
    const map = new Map();
    for (const log of todayLogs) {
      if (!map.has(log.equipmentId)) map.set(log.equipmentId, []);
      map.get(log.equipmentId).push(log);
    }
    return map;
  }, [todayLogs]);

  if (session.status !== "ready") return null; // gated upstream by StaffHome

  return (
    <div className="hc-root">
      <TopBar title="Registro temperature" onBack={onBack} />
      <div style={{ maxWidth: 640, margin: "0 auto", padding: SPACE.lg }}>
        {zones.length === 0 ? (
          <EmptyState title="Nessuna zona configurata" message="Chiedi all'amministratore di creare le zone e gli apparecchi in Anagrafica." />
        ) : (
          <>
            <div style={{ display: "flex", gap: SPACE.xs, overflowX: "auto", marginBottom: SPACE.md, paddingBottom: 2 }}>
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

            <div role="group" aria-label="Fascia oraria" style={{ display: "flex", gap: SPACE.xs, marginBottom: SPACE.lg }}>
              {TIME_SLOTS.map((s) => (
                <button
                  key={s.id}
                  aria-pressed={s.id === slot}
                  onClick={() => setSlot(s.id)}
                  className="hc-btn"
                  style={{
                    flex: 1, padding: "8px 10px", borderRadius: 6, fontSize: TYPE.small, fontWeight: 600, cursor: "pointer",
                    border: `1px solid ${s.id === slot ? "var(--accent)" : "var(--line)"}`,
                    background: s.id === slot ? "var(--bg-alt)" : "var(--card)",
                    color: "var(--ink)",
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {equipmentInZone.length === 0 ? (
              <EmptyState title="Nessun apparecchio in questa zona" message="Aggiungilo in Anagrafica per poterlo controllare qui." />
            ) : (
              equipmentInZone.map((equipment) => (
                <TemperatureEntryCard
                  key={equipment.id}
                  equipment={equipment}
                  slot={slot}
                  todayLogsForEquipment={logsByEquipment.get(equipment.id) || []}
                  userId={session.user.uid}
                  userName={session.name}
                  demoMode={demoTools && session.demoMode}
                  now={now}
                />
              ))
            )}
          </>
        )}
      </div>
    </div>
  );
}

// Dashboard "Oggi": la prima schermata dopo l'accesso.
//
// Gerarchia delle informazioni (dalla più urgente):
//  1. avvisi che richiedono un'azione (lotti scaduti/in scadenza, non
//     conformità aperte), toccabili;
//  2. indicatori sintetici: controlli di oggi, conformità a 7 giorni, non
//     conformità aperte, lotti da controllare;
//  3. "Da fare": il calendario dei controlli del piano HACCP (schedule.js)
//     diviso per momento della giornata, poi settimana e mese. Ogni riga
//     porta dritta al registro giusto, già collegata al controllo;
//  4. colonna laterale: azioni "quando serve" (cotture, merce in arrivo…),
//     scadenze in arrivo, attività recente;
//  5. navigazione completa: barra laterale su schermi larghi, elenco in
//     fondo su telefono (una sola resa alla volta).
//
// Stati sempre scritti, mai affidati al solo colore; nessun linguaggio di
// "ritardo": un controllo è Da fare o Fatto.
import React, { useEffect, useMemo, useState } from "react";
import {
  Thermometer, SprayCan, ChevronRight, CheckCircle2, Circle, CircleDot, AlertTriangle, CalendarClock,
  ClipboardCheck, Activity, Gauge, Boxes, BookText, ChefHat, LayoutGrid,
} from "lucide-react";
import { Logo, StatusPill, STATUS, TYPE, SPACE, useWide, formatTime, toDate, formatDate, measuredAt, TopBar } from "../../ui/shared";
import { NavList } from "../../app/Navigation";
import { subscribeZones } from "../admin/zones";
import CompanyLogo from "../../ui/CompanyLogo.jsx";
import { registerIcon } from "../../ui/icons";
import { allRegisters, displayValue } from "../../core/registers";
import { subscribeEquipment } from "../admin/equipment";
import { subscribeCleaningTasks } from "../cleaning/cleaningTasks";
import { subscribeTodayLogs } from "../temperature/temperatureLogs";
import { subscribeTodayCleaningLogs } from "../cleaning/cleaningLogs";
import { subscribeEntriesSince, subscribeOpenNonConformities, subscribeRecentEntries } from "../registers/registerEntries";
import { subscribeLots, expiryState, daysToExpiry } from "../traceability/lots";
import { effectiveControls, buildSchedule, complianceRate } from "../../core/schedule";
import { planLimits, planCustomRegisters } from "../plan/plan";
import { saveHint, hintVisible } from "../../staff/staffProfile";
import { reportWindowStart, buildStatusReport } from "../../core/statusReport.js";
import MonthSummary from "../receipt/MonthSummary.jsx";

const TODAY_LABEL = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric", month: "long" });

function useDashboardData() {
  const [zones, setZones] = useState([]);
  const [equipment, setEquipment] = useState([]);
  const [cleaningTasks, setCleaningTasks] = useState([]);
  const [tempLogs, setTempLogs] = useState([]);
  const [cleaningLogs, setCleaningLogs] = useState([]);
  const [entries, setEntries] = useState([]);
  const [lots, setLots] = useState([]);
  const [openNc, setOpenNc] = useState([]);
  const [maintenance, setMaintenance] = useState([]);
  const [training, setTraining] = useState([]);
  const log = (what) => (err) => console.error(`[dashboard] Errore ${what}:`, err);
  // Ultimi 30 giorni (resoconto in cima alla Home, core/statusReport.js),
  // dall'inizio della settimana e del mese in cui cadono.
  const windowStart = useMemo(() => reportWindowStart(new Date()), []);
  const [logsReady, setLogsReady] = useState(false);

  useEffect(() => subscribeZones(setZones, log("zone")), []);
  useEffect(() => subscribeEquipment(setEquipment, log("apparecchi")), []);
  useEffect(() => subscribeCleaningTasks(setCleaningTasks, log("pulizie")), []);
  useEffect(() => subscribeTodayLogs(windowStart, (l) => { setTempLogs(l); setLogsReady(true); }, log("temperature")), [windowStart]);
  useEffect(() => subscribeTodayCleaningLogs(windowStart, setCleaningLogs, log("storico pulizie")), [windowStart]);
  useEffect(() => subscribeEntriesSince(windowStart, setEntries, log("registri")), [windowStart]);
  useEffect(() => subscribeLots(setLots, log("lotti")), []);
  useEffect(() => subscribeOpenNonConformities(setOpenNc, log("non conformità")), []);
  useEffect(() => subscribeRecentEntries("manutenzione", setMaintenance, log("manutenzioni"), 100), []);
  useEffect(() => subscribeRecentEntries("formazione", setTraining, log("formazione"), 100), []);
  return { zones, equipment, cleaningTasks, tempLogs, cleaningLogs, entries, lots, openNc, maintenance, training, logsReady };
}

/* ------------------------------ pezzi UI ------------------------------ */

function Card({ title, icon: Icon, children, right, style, ...rest }) {
  return (
    <section className="hc-card" style={{ padding: SPACE.lg, ...style }} {...rest}>
      {title && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE.sm, marginBottom: SPACE.md }}>
          <h2 style={{ margin: 0, fontSize: TYPE.lead, fontWeight: 700, display: "flex", alignItems: "center", gap: SPACE.sm }}>
            {Icon && <Icon size={17} color="var(--accent)" />} {title}
          </h2>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

function Kpi({ label, value, sub, tone, progress }) {
  return (
    <div className="hc-card" style={{ padding: SPACE.md, display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }} data-testid="kpi">
      <span style={{ fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)", fontWeight: 600 }}>{label}</span>
      <span style={{ fontSize: 26, fontWeight: 700, color: tone || "var(--ink)", lineHeight: 1.1 }}>{value}</span>
      {progress !== undefined && (
        <div aria-hidden="true" style={{ height: 6, borderRadius: 3, background: "var(--bg-alt)", overflow: "hidden" }}>
          <div style={{ width: `${Math.round(progress * 100)}%`, height: "100%", background: STATUS.ok, transition: "width .3s" }} />
        </div>
      )}
      {sub && <span style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>{sub}</span>}
    </div>
  );
}

function AlertButton({ color, icon: Icon, children, onClick }) {
  return (
    <button onClick={onClick} className="hc-btn" style={{
      flex: "1 1 260px", display: "flex", alignItems: "center", gap: SPACE.sm, minHeight: 48, padding: "0 14px",
      border: `1.5px solid ${color}`, borderRadius: 12, background: "var(--card)", color: "var(--ink)",
      fontSize: TYPE.body, fontWeight: 600, cursor: "pointer", textAlign: "left",
    }}>
      <Icon size={18} color={color} style={{ flexShrink: 0 }} /> <span style={{ flex: 1 }}>{children}</span> <ChevronRight size={16} color="var(--ink-soft)" />
    </button>
  );
}

const STATUS_VIEW = {
  fatto: { icon: CheckCircle2, color: STATUS.ok, label: "Fatto" },
  parziale: { icon: CircleDot, color: STATUS.info, label: null },
  "da-fare": { icon: Circle, color: STATUS.idle, label: "Da fare" },
};

function iconFor(register, customDefs) {
  if (register === "temperature") return Thermometer;
  if (register === "pulizie") return SprayCan;
  const r = allRegisters(customDefs).find((x) => x.id === register);
  return registerIcon(r?.icon);
}

function TaskRow({ item, customDefs, onOpen }) {
  const view = STATUS_VIEW[item.status];
  const Icon = iconFor(item.register, customDefs);
  const pill = item.status === "parziale" ? `${item.doneCount} di ${item.total}` : view.label;
  const sub = [
    item.register === "temperature" ? `${item.total} ${item.total === 1 ? "apparecchio" : "apparecchi"}` : null,
    item.hint,
    item.responsible === "admin" ? "Responsabile: amministratore" : null,
    item.last ? `${item.status === "fatto" ? "Fatto" : "Ultimo"} alle ${formatTime(item.last.at)} · ${item.last.userName}` : null,
  ].filter(Boolean).join(" · ");
  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className="hc-row hc-btn"
      data-testid="task-row"
      aria-label={`${item.title}: ${pill}`}
      style={{
        width: "100%", display: "flex", alignItems: "center", gap: SPACE.md, minHeight: 56, padding: "8px 10px",
        border: "none", borderRadius: 10, background: "none", color: "var(--ink)", cursor: "pointer", textAlign: "left",
      }}
    >
      <view.icon size={20} color={view.color} style={{ flexShrink: 0 }} aria-hidden="true" />
      <Icon size={18} color="var(--ink-soft)" style={{ flexShrink: 0 }} aria-hidden="true" />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: TYPE.body, fontWeight: 600 }}>{item.title}</span>
        {sub && <span style={{ display: "block", fontSize: TYPE.small, color: "var(--ink-soft)" }}>{sub}</span>}
      </span>
      <StatusPill color={view.color}>{pill}</StatusPill>
      <ChevronRight size={16} color="var(--ink-soft)" style={{ flexShrink: 0 }} aria-hidden="true" />
    </button>
  );
}

function deadlinesFrom({ lots, maintenance, training, documents, warningDays }) {
  const out = [];
  const horizon = 30;
  for (const l of lots) {
    const state = expiryState(l, new Date(), warningDays);
    if (state === "scaduto" || state === "in-scadenza") out.push({ key: `lot-${l.id}`, kind: "Lotto", title: `${l.product} · ${l.code}`, date: l.expiry, target: { area: "lotti", filtro: state === "scaduto" ? "scaduti" : "in-scadenza" } });
  }
  const latest = (list, keyOf) => {
    const m = new Map();
    for (const e of list) { const k = keyOf(e); if (!m.has(k)) m.set(k, e); }
    return [...m.values()];
  };
  for (const e of latest(maintenance, (x) => x.values?.equipment)) {
    if (e.values?.nextDue) out.push({ key: `man-${e.id}`, kind: "Manutenzione", title: e.values.equipment, date: e.values.nextDue, target: { area: "registro", registro: "manutenzione" } });
  }
  for (const e of latest(training, (x) => `${x.values?.person}|${x.values?.course}`)) {
    if (e.values?.expiry) out.push({ key: `for-${e.id}`, kind: "Attestato", title: `${e.values.person} · ${e.values.course}`, date: e.values.expiry, target: { area: "registro", registro: "formazione" } });
  }
  for (const d of documents) {
    if (d.expiry) out.push({ key: `doc-${d.id}`, kind: "Documento", title: d.title, date: d.expiry, target: { area: "piano" } });
  }
  return out
    .map((d) => ({ ...d, days: daysToExpiry(d.date) }))
    .filter((d) => d.days !== null && d.days <= horizon)
    .sort((a, b) => a.days - b.days);
}

function DeadlineRow({ d, onOpen }) {
  const color = d.days < 0 ? STATUS.danger : d.days <= 7 ? STATUS.waiting : STATUS.info;
  const label = d.days < 0 ? "Scaduto" : d.days === 0 ? "Oggi" : `tra ${d.days} g`;
  return (
    <button type="button" onClick={() => onOpen(d.target)} className="hc-row hc-btn" data-testid="deadline-row" style={{
      width: "100%", display: "flex", alignItems: "center", gap: SPACE.sm, minHeight: 48, padding: "6px 8px",
      border: "none", borderRadius: 10, background: "none", color: "var(--ink)", cursor: "pointer", textAlign: "left",
    }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: TYPE.small, color: "var(--ink-soft)" }}>{d.kind} · {displayValue({ type: "date" }, d.date)}</span>
        <span style={{ display: "block", fontSize: TYPE.body, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.title}</span>
      </span>
      <StatusPill color={color}>{label}</StatusPill>
    </button>
  );
}

function recentActivity({ tempLogs, cleaningLogs, entries, equipment, customDefs }) {
  const eqName = (id) => equipment.find((e) => e.id === id)?.name || "Apparecchio";
  const regLabel = (id) => (id === "produzione" ? "Produzione" : allRegisters(customDefs).find((r) => r.id === id)?.label || id);
  const items = [
    ...tempLogs.map((l) => ({ id: `t-${l.id}`, at: measuredAt(l), user: l.userName, text: `${eqName(l.equipmentId)}: ${String(l.value).replace(".", ",")} °C`, bad: l.outOfRange, icon: Thermometer })),
    ...cleaningLogs.map((l) => ({ id: `c-${l.id}`, at: measuredAt(l), user: l.userName, text: l.taskName, bad: false, icon: SprayCan })),
    ...entries.map((e) => ({ id: `e-${e.id}`, at: measuredAt(e), user: e.userName, text: `${regLabel(e.registerType)}${e.values?.product ? `: ${e.values.product}` : ""}`, bad: e.nonConforming, icon: iconFor(e.registerType, customDefs) })),
  ];
  return items.sort((a, b) => (toDate(b.at) || new Date()) - (toDate(a.at) || new Date())).slice(0, 8);
}

/* ------------------------------ situazione per area ------------------------------ */

const isToday = (v) => { const d = toDate(v); return d && d.toDateString() === new Date().toDateString(); };
const daysAgo = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - n); return d; };

function AreaCard({ title, icon: Icon, onOpen, children, testId }) {
  return (
    <section className="hc-card" style={{ padding: SPACE.lg, display: "flex", flexDirection: "column", gap: SPACE.sm }} data-testid={testId} aria-label={title}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE.sm }}>
        <h3 style={{ margin: 0, fontSize: TYPE.body, fontWeight: 700, display: "flex", alignItems: "center", gap: SPACE.sm }}>
          <Icon size={16} color="var(--accent)" /> {title}
        </h3>
        <button type="button" onClick={onOpen} className="hc-btn" aria-label={`Apri ${title}`} style={{
          minHeight: 36, padding: "0 10px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)",
          cursor: "pointer", fontSize: TYPE.small, display: "inline-flex", alignItems: "center", gap: 4,
        }}>Apri <ChevronRight size={14} /></button>
      </div>
      {children}
    </section>
  );
}

function MiniRow({ label, sub, pill }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: SPACE.sm, padding: "5px 0", borderBottom: "1px solid var(--line)", fontSize: TYPE.small }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
        {sub && <span style={{ display: "block", color: "var(--ink-soft)" }}>{sub}</span>}
      </span>
      {pill}
    </div>
  );
}

function Stat({ value, label, tone }) {
  return (
    <div style={{ flex: "1 1 0", minWidth: 0 }}>
      <div style={{ fontSize: 20, fontWeight: 700, color: tone || "var(--ink)" }}>{value}</div>
      <div style={{ fontSize: TYPE.tiny, color: "var(--ink-soft)" }}>{label}</div>
    </div>
  );
}

function AreaOverview({ data, modules, planDoc, customDefs, limits, go }) {
  const zoneName = (id) => data.zones.find((z) => z.id === id)?.name || "";
  const equipment = data.equipment.filter((e) => e.active !== false);
  const todayTemps = data.tempLogs.filter((l) => isToday(measuredAt(l)));
  const weekStart = daysAgo(6);
  const weekOut = data.tempLogs.filter((l) => l.outOfRange && (toDate(measuredAt(l)) || new Date()) >= weekStart).length;
  const todayClean = data.cleaningLogs.filter((l) => isToday(measuredAt(l)));
  const recentEntries = data.entries.filter((e) => (toDate(measuredAt(e)) || new Date()) >= weekStart);
  const registers = allRegisters(customDefs).filter((r) => r.custom || modules?.[r.id] !== false);
  const productions = data.entries.filter((e) => e.registerType === "produzione");
  const available = data.lots.filter((l) => l.status === "disponibile");
  const expired = available.filter((l) => expiryState(l, new Date(), limits.expiryWarningDays) === "scaduto");
  const expiring = available.filter((l) => expiryState(l, new Date(), limits.expiryWarningDays) === "in-scadenza");
  const plan = planDoc?.plan;
  const docsSoon = (plan?.documents || []).filter((d) => { const n = daysToExpiry(d.expiry); return n !== null && n <= 60; });

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: SPACE.lg }}>
      <AreaCard title="Temperature" icon={Thermometer} onOpen={() => go("temperature")} testId="area-temperature">
        <div style={{ display: "flex", gap: SPACE.md }}>
          <Stat value={todayTemps.length} label="letture oggi" />
          <Stat value={weekOut} label="fuori range (7 giorni)" tone={weekOut ? STATUS.danger : undefined} />
        </div>
        {equipment.length === 0 ? <span style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>Nessun apparecchio configurato.</span>
          : equipment.map((e) => {
            const last = todayTemps.find((l) => l.equipmentId === e.id);
            const pill = !last ? <StatusPill color={STATUS.idle}>Nessuna lettura oggi</StatusPill>
              : last.outOfRange ? <StatusPill color={STATUS.danger}>{`${String(last.value).replace(".", ",")} °C · fuori range`}</StatusPill>
              : <StatusPill color={STATUS.ok}>{`${String(last.value).replace(".", ",")} °C`}</StatusPill>;
            return <MiniRow key={e.id} label={e.name} sub={`${zoneName(e.zoneId)} · ${e.tMin}° / ${e.tMax}°C${last ? ` · ${formatTime(measuredAt(last))}` : ""}`} pill={pill} />;
          })}
      </AreaCard>

      <AreaCard title="Pulizia e sanificazione" icon={SprayCan} onOpen={() => go("pulizie")} testId="area-pulizie">
        <div style={{ display: "flex", gap: SPACE.md }}>
          <Stat value={todayClean.length} label="eseguite oggi" />
          <Stat value={data.cleaningTasks.filter((t) => t.active !== false).length} label="mansioni nel piano" />
        </div>
        {todayClean.slice(0, 4).map((l) => <MiniRow key={l.id} label={l.taskName} sub={`${formatTime(measuredAt(l))} · ${l.userName}`} />)}
      </AreaCard>

      <AreaCard title="Registri" icon={ClipboardCheck} onOpen={() => go("registro", { registro: registers[0]?.id })} testId="area-registri">
        {registers.map((r) => {
          const mine = data.entries.filter((e) => e.registerType === r.id);
          const week = recentEntries.filter((e) => e.registerType === r.id);
          const bad = week.filter((e) => e.nonConforming).length;
          return (
            <button key={r.id} type="button" onClick={() => go("registro", { registro: r.id })} className="hc-row hc-btn" style={{ border: "none", background: "none", padding: 0, textAlign: "left", cursor: "pointer", color: "var(--ink)" }}>
              <MiniRow label={r.label} sub={mine[0] ? `Ultima: ${formatDate(measuredAt(mine[0]))} · ${week.length} negli ultimi 7 giorni` : "Nessuna registrazione recente"}
                pill={bad ? <StatusPill color={STATUS.danger}>{`${bad} non conform${bad === 1 ? "e" : "i"}`}</StatusPill> : null} />
            </button>
          );
        })}
      </AreaCard>

      <AreaCard title="Magazzino lotti" icon={Boxes} onOpen={() => go("lotti")} testId="area-lotti">
        <div style={{ display: "flex", gap: SPACE.md }}>
          <Stat value={available.length} label="disponibili" />
          <Stat value={expiring.length} label="in scadenza" tone={expiring.length ? STATUS.waiting : undefined} />
          <Stat value={expired.length} label="scaduti" tone={expired.length ? STATUS.danger : undefined} />
        </div>
        {[...expired, ...expiring].slice(0, 3).map((l) => (
          <MiniRow key={l.id} label={l.product} sub={`Lotto ${l.code} · scad. ${displayValue({ type: "date" }, l.expiry)}`} />
        ))}
      </AreaCard>

      <AreaCard title="Produzioni" icon={ChefHat} onOpen={() => go("produzioni")} testId="area-produzioni">
        <div style={{ display: "flex", gap: SPACE.md }}>
          <Stat value={productions.filter((e) => isToday(measuredAt(e))).length} label="oggi" />
          <Stat value={productions.filter((e) => (toDate(measuredAt(e)) || new Date()) >= weekStart).length} label="ultimi 7 giorni" />
        </div>
        {productions.slice(0, 3).map((e) => <MiniRow key={e.id} label={e.values?.product} sub={`Lotto ${e.values?.lot} · ${formatDate(measuredAt(e))}`} />)}
      </AreaCard>

      <AreaCard title="Non conformità" icon={AlertTriangle} onOpen={() => go("registro", { registro: "nonconformita" })} testId="area-nc">
        <Stat value={data.openNc.length} label="aperte" tone={data.openNc.length ? STATUS.waiting : undefined} />
        {data.openNc.slice(0, 3).map((e) => <MiniRow key={e.id} label={e.values?.area} sub={e.values?.description} />)}
      </AreaCard>

      <AreaCard title="Piano HACCP" icon={BookText} onOpen={() => go("piano")} testId="area-piano">
        {plan ? (
          <>
            <MiniRow label={plan.establishment.name} sub={plan.establishment.manualVersion || "Manuale importato"} />
            <div style={{ display: "flex", gap: SPACE.md }}>
              <Stat value={plan.controls.length} label="controlli" />
              <Stat value={(plan.ccp || []).length} label="CCP" />
              <Stat value={docsSoon.length} label="documenti in scadenza" tone={docsSoon.length ? STATUS.waiting : undefined} />
            </div>
          </>
        ) : <span style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>Nessun manuale importato: controlli di base attivi.</span>}
      </AreaCard>
    </div>
  );
}

// Banner per l'admin finché il manuale HACCP non è importato: porta
// all'importazione (in Impostazioni) oppure si rimanda a domani o si spegne
// per sempre. La scelta vale per l'account (hints.importaManuale) e sparisce
// subito, anche prima che il server confermi.
const PLAN_HINT = "importaManuale";
function ImportPlanBanner({ session, go }) {
  const [hidden, setHidden] = useState(false);
  if (hidden || !hintVisible(session.hints, PLAN_HINT)) return null;
  const dismiss = (value) => {
    setHidden(true);
    saveHint(session.user.uid, PLAN_HINT, value).catch((err) => console.error("[home] Avviso non salvato:", err));
  };
  const tomorrow = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const link = { minHeight: 44, padding: "0 12px", borderRadius: 10, border: "none", background: "transparent", color: "var(--ink)", cursor: "pointer", fontSize: TYPE.small, textDecoration: "underline" };
  return (
    <section role="region" aria-label="Importa il manuale HACCP" className="hc-card" style={{ padding: SPACE.lg, borderLeft: "4px solid var(--accent)", display: "flex", gap: SPACE.md, alignItems: "center", flexWrap: "wrap" }}>
      <BookText size={22} color="var(--accent)" aria-hidden />
      <div style={{ flex: "1 1 260px" }}>
        <div style={{ fontWeight: 700, fontSize: TYPE.body }}>Importa il manuale HACCP del locale</div>
        <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>
          Con il manuale la Home segue il tuo piano: controlli, frequenze, limiti e registri del locale. Ora usa i controlli di base.
        </div>
      </div>
      <div style={{ display: "flex", gap: SPACE.xs, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" className="hc-btn" onClick={() => go("impostazioni", { scheda: "piano" })} style={{
          minHeight: 44, padding: "0 16px", borderRadius: 10, border: "none", background: "var(--primary)", color: "var(--primary-ink)",
          cursor: "pointer", fontSize: TYPE.small, fontWeight: 600,
        }}>Importa ora</button>
        <button type="button" className="hc-btn" style={link} onClick={() => dismiss(tomorrow())}>Ricordamelo domani</button>
        <button type="button" className="hc-btn" style={link} onClick={() => dismiss("mai")}>Non ricordarmelo più</button>
      </div>
    </section>
  );
}

/* ------------------------------ dashboard ------------------------------ */

export default function Dashboard({ session, groups, modules, planDoc, canAdmin, go }) {
  const wide = useWide();
  const data = useDashboardData();
  const customDefs = planCustomRegisters(planDoc);
  const limits = planLimits(planDoc);
  const customLabels = Object.fromEntries(allRegisters(customDefs).map((r) => [r.id, r.label]));

  const { controls, fromPlan } = effectiveControls(planDoc, data.cleaningTasks);
  // I controlli su registri spenti in "Moduli attivi" non compaiono.
  const enabledControls = controls.filter((c) => ["temperature", "pulizie"].includes(c.register) || modules?.[c.register] !== false);
  const schedule = buildSchedule({
    controls: enabledControls, equipment: data.equipment, tempLogs: data.tempLogs, cleaningLogs: data.cleaningLogs,
    entries: data.entries, customLabels,
  });

  const statusReport = useMemo(() => buildStatusReport({
    controls: enabledControls, equipment: data.equipment, tempLogs: data.tempLogs, cleaningLogs: data.cleaningLogs,
    entries: data.entries, openNc: data.openNc, customLabels,
  }), [data.equipment, data.tempLogs, data.cleaningLogs, data.entries, data.openNc, planDoc, modules, data.cleaningTasks]); // eslint-disable-line react-hooks/exhaustive-deps
  const compliance = complianceRate({ tempLogs: data.tempLogs, entries: data.entries });
  const expired = data.lots.filter((l) => expiryState(l, new Date(), limits.expiryWarningDays) === "scaduto").length;
  const expiring = data.lots.filter((l) => expiryState(l, new Date(), limits.expiryWarningDays) === "in-scadenza").length;
  // Al massimo 4 lotti (il dettaglio completo è in Lotti), poi
  // manutenzioni, attestati e documenti del piano, per data.
  const allDeadlines = deadlinesFrom({ ...data, documents: planDoc?.plan?.documents || [], warningDays: limits.expiryWarningDays });
  const deadlines = [...allDeadlines.filter((d) => d.kind === "Lotto").slice(0, 4), ...allDeadlines.filter((d) => d.kind !== "Lotto")]
    .sort((a, b) => a.days - b.days).slice(0, 8);
  const activity = recentActivity({ ...data, customDefs });
  const establishment = planDoc?.plan?.establishment;

  const openTask = (item) => {
    if (item.register === "temperature") go("temperature", { fascia: item.moment ? item.moment : null });
    else if (item.register === "pulizie") go("pulizie");
    else go("registro", { registro: item.register, controllo: item.controlId });
  };
  const openTarget = (t) => go(t.area, t);

  const alerts = [];
  if (expired > 0) alerts.push(<AlertButton key="exp" color={STATUS.danger} icon={CalendarClock} onClick={() => go("lotti", { filtro: "scaduti" })}>{expired} {expired === 1 ? "lotto scaduto" : "lotti scaduti"} in magazzino</AlertButton>);
  if (expiring > 0) alerts.push(<AlertButton key="exg" color={STATUS.waiting} icon={CalendarClock} onClick={() => go("lotti", { filtro: "in-scadenza" })}>{expiring} {expiring === 1 ? "lotto in scadenza" : "lotti in scadenza"} nei prossimi giorni</AlertButton>);
  if (data.openNc.length > 0) alerts.push(<AlertButton key="nc" color={STATUS.waiting} icon={AlertTriangle} onClick={() => go("registro", { registro: "nonconformita" })}>{data.openNc.length} {data.openNc.length === 1 ? "non conformità aperta" : "non conformità aperte"}</AlertButton>);

  const { done, total } = schedule.progress;
  const header = (
    <header style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: SPACE.md, flexWrap: "wrap" }}>
      <div>
        <div style={{ fontSize: TYPE.body, color: "var(--ink-soft)", textTransform: "capitalize" }}>{TODAY_LABEL.format(new Date())}</div>
        <h1 className="hc-display" style={{ margin: "2px 0 0", fontSize: TYPE.display }}>Ciao, {session.name}</h1>
        <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>Home · riepilogo della situazione</div>
        <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginTop: 4, display: "flex", alignItems: "center", gap: 6 }}>
          <BookText size={14} />
          {fromPlan
            ? <span data-testid="plan-badge">Piano HACCP: {establishment?.name}{establishment?.manualVersion ? ` · ${establishment.manualVersion}` : ""}</span>
            : <span data-testid="plan-badge">Controlli di base (nessun manuale HACCP importato)</span>}
        </div>
      </div>
    </header>
  );

  const kpis = (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${wide ? 4 : 2}, minmax(0, 1fr))`, gap: SPACE.md }}>
      <Kpi label="Controlli di oggi" value={total ? `${done}/${total}` : "—"} progress={total ? done / total : undefined} sub={total ? (done === total ? "Tutti fatti" : `${total - done} da fare`) : "Nessun controllo previsto"} />
      <Kpi label="Conformità 7 giorni" value={compliance ? `${compliance.rate}%` : "—"} tone={compliance && compliance.rate < 90 ? STATUS.waiting : undefined} sub={compliance ? `${compliance.total} registrazioni, ${compliance.bad} non conformi` : "Nessuna registrazione"} />
      <Kpi label="Non conformità aperte" value={data.openNc.length} tone={data.openNc.length ? STATUS.waiting : undefined} sub={data.openNc.length ? "Da chiudere" : "Nessuna"} />
      <Kpi label="Lotti da controllare" value={expired + expiring} tone={expired ? STATUS.danger : expiring ? STATUS.waiting : undefined} sub={`${expired} scaduti, ${expiring} in scadenza`} />
    </div>
  );

  const todo = (
    <Card title="Da fare" icon={ClipboardCheck} data-testid="todo-card">
      {schedule.sections.length === 0 ? (
        <div style={{ fontSize: TYPE.body, color: "var(--ink-soft)" }}>Nessun controllo programmato per oggi.</div>
      ) : schedule.sections.map((section) => (
        <div key={section.id} style={{ marginBottom: SPACE.md }} role="group" aria-label={section.label}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)", fontWeight: 600, padding: "0 10px", margin: "4px 0" }}>
            <span>{section.label}</span>
            <span>{section.items.filter((i) => i.status === "fatto").length}/{section.items.length}</span>
          </div>
          {section.items.map((item) => <TaskRow key={item.key} item={item} customDefs={customDefs} onOpen={openTask} />)}
        </div>
      ))}
    </Card>
  );

  const onDemand = schedule.onDemand.length > 0 && (
    <Card title="Quando serve" icon={Gauge}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: SPACE.sm }}>
        {schedule.onDemand.map((c) => {
          const Icon = iconFor(c.register, customDefs);
          const label = c.title || customLabels[c.register] || c.register;
          return (
            <button key={c.id} type="button" onClick={() => go("registro", { registro: c.register, controllo: c.id })} className="hc-btn" style={{
              minHeight: 44, padding: "0 14px", borderRadius: 22, border: "1.5px solid var(--line)", background: "var(--card)", color: "var(--ink)",
              cursor: "pointer", fontSize: TYPE.small, fontWeight: 600, display: "flex", alignItems: "center", gap: 6,
            }} aria-label={`Registra: ${label}`}>
              <Icon size={15} color="var(--accent)" /> {label}
            </button>
          );
        })}
      </div>
    </Card>
  );

  const deadlinesCard = (
    <Card title="Scadenze" icon={CalendarClock}>
      {deadlines.length === 0
        ? <div style={{ fontSize: TYPE.body, color: "var(--ink-soft)" }}>Nessuna scadenza nei prossimi 30 giorni.</div>
        : deadlines.map((d) => <DeadlineRow key={d.key} d={d} onOpen={openTarget} />)}
    </Card>
  );

  const activityCard = (
    <Card title="Attività recente" icon={Activity}>
      {activity.length === 0 ? <div style={{ fontSize: TYPE.body, color: "var(--ink-soft)" }}>Ancora nessuna registrazione.</div> : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {activity.map((a) => (
            <li key={a.id} style={{ display: "flex", gap: SPACE.sm, alignItems: "center", padding: "6px 2px", fontSize: TYPE.small, borderBottom: "1px solid var(--line)" }}>
              <a.icon size={15} color={a.bad ? STATUS.danger : "var(--ink-soft)"} style={{ flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {a.text}{a.bad ? " · non conforme" : ""}
              </span>
              <span style={{ color: "var(--ink-soft)", whiteSpace: "nowrap" }}>{formatDate(a.at) === formatDate(new Date()) ? formatTime(a.at) : formatDate(a.at)} · {a.user}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );

  const main = (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE.lg }}>
      {header}
      {data.logsReady && <MonthSummary report={statusReport} onOpen={openTask} onPreview={() => go("scontrino")} />}
      {planDoc !== undefined && !fromPlan && canAdmin && <ImportPlanBanner session={session} go={go} />}
      {alerts.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: SPACE.sm }} aria-label="Avvisi">{alerts}</div>}
      {kpis}
      <div style={{ display: "grid", gridTemplateColumns: wide ? "minmax(0, 1.6fr) minmax(0, 1fr)" : "minmax(0, 1fr)", gap: SPACE.lg, alignItems: "start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE.lg }}>{todo}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE.lg }}>{onDemand}{deadlinesCard}{activityCard}</div>
      </div>
      <section aria-label="Situazione per area" style={{ display: "flex", flexDirection: "column", gap: SPACE.md }}>
        <h2 style={{ margin: 0, fontSize: TYPE.heading, fontWeight: 700, display: "flex", alignItems: "center", gap: SPACE.sm }}>
          <LayoutGrid size={19} color="var(--accent)" /> Situazione per area
        </h2>
        <AreaOverview data={data} modules={modules} planDoc={planDoc} customDefs={customDefs} limits={limits} go={go} />
      </section>
    </div>
  );

  // Su schermi larghi la barra laterale è globale (AppLayout in App.jsx).
  if (wide) {
    return <main className="hc-root" style={{ padding: SPACE.xxl, maxWidth: 1280, width: "100%" }}>{main}</main>;
  }

  return (
    <div className="hc-root">
      {/* Barra in alto del telefono, come nel menù (con "Sala" ed "Esci"). */}
      <TopBar title="Home" />
      <div style={{ maxWidth: 760, margin: "0 auto", padding: `${SPACE.lg}px ${SPACE.lg}px ${SPACE.xxl}px`, display: "flex", flexDirection: "column", gap: SPACE.lg }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE.md }}>
          <Logo size={20} />
          <CompanyLogo height={40} />
        </div>
        {main}
        <Card title="Tutte le sezioni" icon={Boxes}>
          <NavList groups={groups} activeKey="home" showHome={false} session={session} onChoose={(opt) => go(opt.area, { registro: opt.registro })} />
        </Card>
      </div>
    </div>
  );
}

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
  Thermometer, SprayCan, ChevronRight, LogOut, CheckCircle2, Circle, CircleDot, AlertTriangle, CalendarClock,
  ClipboardCheck, Activity, Gauge, Boxes, BookText, Upload,
} from "lucide-react";
import { Logo, StatusPill, STATUS, TYPE, SPACE, useWide, formatTime, toDate, formatDate, measuredAt } from "./shared";
import { staffLogout } from "./staff-shared";
import { registerIcon } from "./icons";
import { allRegisters, displayValue } from "./registers";
import { subscribeEquipment } from "./equipment";
import { subscribeCleaningTasks } from "./cleaningTasks";
import { subscribeTodayLogs } from "./temperatureLogs";
import { subscribeTodayCleaningLogs } from "./cleaningLogs";
import { subscribeEntriesSince, subscribeOpenNonConformities, subscribeRecentEntries } from "./registerEntries";
import { subscribeLots, expiryState, daysToExpiry } from "./lots";
import { effectiveControls, buildSchedule, complianceRate, startOfMonth } from "./schedule";
import { planLimits, planCustomRegisters } from "./plan";

const TODAY_LABEL = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric", month: "long" });

function since(daysBack, extra) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysBack);
  return extra && extra < d ? extra : d;
}

function useDashboardData() {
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
  const windowStart = useMemo(() => since(6, startOfMonth(new Date())), []);

  useEffect(() => subscribeEquipment(setEquipment, log("apparecchi")), []);
  useEffect(() => subscribeCleaningTasks(setCleaningTasks, log("pulizie")), []);
  useEffect(() => subscribeTodayLogs(since(6), setTempLogs, log("temperature")), []);
  useEffect(() => subscribeTodayCleaningLogs(windowStart, setCleaningLogs, log("storico pulizie")), [windowStart]);
  useEffect(() => subscribeEntriesSince(windowStart, setEntries, log("registri")), [windowStart]);
  useEffect(() => subscribeLots(setLots, log("lotti")), []);
  useEffect(() => subscribeOpenNonConformities(setOpenNc, log("non conformità")), []);
  useEffect(() => subscribeRecentEntries("manutenzione", setMaintenance, log("manutenzioni"), 100), []);
  useEffect(() => subscribeRecentEntries("formazione", setTraining, log("formazione"), 100), []);
  return { equipment, cleaningTasks, tempLogs, cleaningLogs, entries, lots, openNc, maintenance, training };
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

/* ------------------------------ navigazione ------------------------------ */

function NavList({ groups, onChoose, compact }) {
  return (
    <nav aria-label="Sezioni">
      {groups.map((g) => g.items.length > 0 && (
        <div key={g.id} style={{ marginBottom: SPACE.lg }}>
          <div style={{ fontSize: TYPE.tiny, letterSpacing: 0.8, textTransform: "uppercase", color: "var(--ink-soft)", fontWeight: 600, padding: "0 10px", marginBottom: 4 }}>
            {g.label}
          </div>
          {g.items.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => onChoose(opt)}
              className="hc-row hc-btn"
              style={{
                width: "100%", display: "flex", alignItems: "center", gap: SPACE.md, minHeight: compact ? 44 : 48, padding: "0 10px",
                border: "none", borderRadius: 10, background: "none", color: "var(--ink)", cursor: "pointer", textAlign: "left", fontSize: TYPE.body,
              }}
            >
              <opt.icon size={18} color="var(--ink-soft)" style={{ flexShrink: 0 }} />
              <span style={{ flex: 1 }}>{opt.label}</span>
              {!compact && <ChevronRight size={15} color="var(--ink-soft)" />}
            </button>
          ))}
        </div>
      ))}
    </nav>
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
        <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginTop: 4, display: "flex", alignItems: "center", gap: 6 }}>
          <BookText size={14} />
          {fromPlan
            ? <span data-testid="plan-badge">Piano HACCP: {establishment?.name}{establishment?.manualVersion ? ` · ${establishment.manualVersion}` : ""}</span>
            : <span data-testid="plan-badge">Controlli di base (nessun manuale HACCP importato)</span>}
        </div>
      </div>
      {!fromPlan && canAdmin && (
        <button type="button" onClick={() => go("anagrafica", { scheda: "piano" })} className="hc-btn" style={{
          minHeight: 44, padding: "0 14px", borderRadius: 10, border: "1.5px solid var(--line)", background: "var(--card)", color: "var(--ink)",
          cursor: "pointer", fontSize: TYPE.small, fontWeight: 600, display: "flex", alignItems: "center", gap: 6,
        }}>
          <Upload size={15} /> Importa il manuale HACCP
        </button>
      )}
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

  const logout = (
    <button onClick={staffLogout} className="hc-btn" style={{ minHeight: 44, background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer", fontSize: TYPE.small, display: "flex", alignItems: "center", gap: 6, padding: "0 10px" }}>
      <LogOut size={14} /> Esci
    </button>
  );

  const main = (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE.lg }}>
      {header}
      {alerts.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: SPACE.sm }} aria-label="Avvisi">{alerts}</div>}
      {kpis}
      <div style={{ display: "grid", gridTemplateColumns: wide ? "minmax(0, 1.6fr) minmax(0, 1fr)" : "minmax(0, 1fr)", gap: SPACE.lg, alignItems: "start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE.lg }}>{todo}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE.lg }}>{onDemand}{deadlinesCard}{activityCard}</div>
      </div>
    </div>
  );

  if (wide) {
    return (
      <div className="hc-root" style={{ display: "grid", gridTemplateColumns: "264px minmax(0, 1fr)", minHeight: "100vh" }}>
        <aside style={{ borderRight: "1px solid var(--line)", background: "var(--card)", padding: `${SPACE.xl}px ${SPACE.md}px`, position: "sticky", top: 0, height: "100vh", overflowY: "auto", display: "flex", flexDirection: "column" }}>
          <div style={{ padding: "0 10px", marginBottom: SPACE.xl }}><Logo size={22} /></div>
          <div style={{ flex: 1 }}><NavList groups={groups} onChoose={(opt) => go(opt.area, { registro: opt.registro })} compact /></div>
          {logout}
        </aside>
        <main style={{ padding: SPACE.xxl, maxWidth: 1240, width: "100%" }}>{main}</main>
      </div>
    );
  }

  return (
    <div className="hc-root" style={{ padding: `${SPACE.xl}px ${SPACE.lg}px ${SPACE.xxl}px` }}>
      <div style={{ maxWidth: 760, margin: "0 auto", display: "flex", flexDirection: "column", gap: SPACE.lg }}>
        <Logo size={22} />
        {main}
        <Card title="Tutte le sezioni" icon={Boxes}>
          <NavList groups={groups} onChoose={(opt) => go(opt.area, { registro: opt.registro })} />
        </Card>
        {logout}
      </div>
    </div>
  );
}

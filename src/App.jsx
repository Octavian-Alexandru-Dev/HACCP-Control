// App shell: login/role gating, dashboard, and area routing. Everything
// here is staff-only (no public customer-facing view, unlike the digital
// menu project) — session gating lives at the top instead of splitting a
// light public bundle from a heavy staff one.
//
// Navigation is URL-driven (useUrlState, no router): ?sezione=<area>, plus
// &registro=<id> for the declarative registers (registers.js), so every
// screen is reachable from a bookmark and the browser's Back button works.
import React, { Suspense, lazy, useEffect, useState } from "react";
import {
  ShieldCheck, Thermometer, SprayCan, FileDown, UserCircle, LogOut, Sparkles, ChefHat, Boxes, BookOpen, BookMarked,
  AlertTriangle, CalendarClock,
} from "lucide-react";
import { Logo, TYPE, SPACE, STATUS, useUrlState, FALLBACK_STYLE } from "./shared";
import {
  useStaffSession, StaffLoginScreen, StaffMessageScreen, StaffLoadingScreen, staffLogout,
} from "./staff-shared";
import { REGISTERS, REGISTER_GROUPS } from "./registers";
import { registerIcon } from "./icons";
import { subscribeModules, isModuleEnabled } from "./settings";
import { subscribeLots, expiryState } from "./lots";
import { subscribeOpenNonConformities } from "./registerEntries";

const TemperatureCheck = lazy(() => import("./TemperatureCheck.jsx"));
const CleaningPlan = lazy(() => import("./CleaningPlan.jsx"));
const Admin = lazy(() => import("./Admin.jsx"));
const Report = lazy(() => import("./Report.jsx"));
const DemoData = lazy(() => import("./DemoData.jsx"));
const Profile = lazy(() => import("./Profile.jsx"));
const PrintReport = lazy(() => import("./PrintReport.jsx"));
const RegisterView = lazy(() => import("./RegisterView.jsx"));
const Production = lazy(() => import("./Production.jsx"));
const Traceability = lazy(() => import("./Traceability.jsx"));
const Recipes = lazy(() => import("./Recipes.jsx"));
const Guide = lazy(() => import("./Guide.jsx"));
const Label = lazy(() => import("./Label.jsx"));

const TODAY_LABEL = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric", month: "long" });

function Tile({ opt, onChoose }) {
  return (
    <button
      onClick={() => onChoose(opt)}
      className="hc-btn hc-card"
      style={{
        display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8,
        minHeight: 104, padding: "18px 10px", cursor: "pointer", color: "var(--ink)",
      }}
    >
      <opt.icon size={26} color="var(--primary)" />
      <span style={{ fontSize: TYPE.small, fontWeight: 600, textAlign: "center", lineHeight: 1.25 }}>{opt.label}</span>
    </button>
  );
}

function AlertBanner({ color, icon: Icon, children, onClick }) {
  return (
    <button
      onClick={onClick}
      className="hc-btn"
      style={{
        width: "100%", display: "flex", alignItems: "center", gap: SPACE.sm, minHeight: 48, padding: "0 14px",
        border: `1.5px solid ${color}`, borderRadius: 12, background: "var(--card)", color: "var(--ink)",
        fontSize: TYPE.body, fontWeight: 600, cursor: "pointer", textAlign: "left",
      }}
    >
      <Icon size={18} color={color} style={{ flexShrink: 0 }} /> {children}
    </button>
  );
}

function Dashboard({ session, groups, alerts, onChoose }) {
  return (
    <div className="hc-root" style={{ minHeight: "100vh", padding: "32px 16px 32px" }}>
      <div style={{ maxWidth: 760, margin: "0 auto", display: "flex", flexDirection: "column", gap: SPACE.xl }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: SPACE.md }}>
          <Logo size={28} />
          <div style={{ textAlign: "center" }}>
            <div className="hc-display" style={{ fontSize: TYPE.display }}>Ciao, {session.name}</div>
            <div style={{ fontSize: TYPE.body, color: "var(--ink-soft)", marginTop: 4, textTransform: "capitalize" }}>
              {TODAY_LABEL.format(new Date())}
            </div>
          </div>
        </div>

        {alerts.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: SPACE.sm }} aria-label="Avvisi">
            {alerts.map((a) => <AlertBanner key={a.key} color={a.color} icon={a.icon} onClick={a.onClick}>{a.text}</AlertBanner>)}
          </div>
        )}

        {groups.map((g) => g.items.length > 0 && (
          <section key={g.id} aria-label={g.label}>
            <div style={{ fontSize: TYPE.tiny, letterSpacing: 0.8, textTransform: "uppercase", color: "var(--ink-soft)", marginBottom: SPACE.sm, fontWeight: 600 }}>
              {g.label}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: SPACE.md }}>
              {g.items.map((opt) => <Tile key={opt.key} opt={opt} onChoose={onChoose} />)}
            </div>
          </section>
        ))}

        <button onClick={staffLogout} className="hc-btn" style={{ alignSelf: "center", minHeight: 44, background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer", fontSize: TYPE.small, display: "flex", alignItems: "center", gap: 6 }}>
          <LogOut size={13} /> Esci
        </button>
      </div>
    </div>
  );
}

function useDashboardAlerts(enabled, { onExpiring, onOpenNc }) {
  const [lots, setLots] = useState([]);
  const [openNc, setOpenNc] = useState([]);
  useEffect(() => (enabled ? subscribeLots(setLots, (err) => console.error("[dashboard] Errore lotti:", err)) : undefined), [enabled]);
  useEffect(() => (enabled ? subscribeOpenNonConformities(setOpenNc, (err) => console.error("[dashboard] Errore non conformità:", err)) : undefined), [enabled]);

  const expired = lots.filter((l) => expiryState(l) === "scaduto").length;
  const expiring = lots.filter((l) => expiryState(l) === "in-scadenza").length;
  const alerts = [];
  if (expired > 0) alerts.push({ key: "expired", color: STATUS.danger, icon: CalendarClock, text: `${expired} ${expired === 1 ? "lotto scaduto" : "lotti scaduti"} in magazzino`, onClick: () => onExpiring("scaduti") });
  if (expiring > 0) alerts.push({ key: "expiring", color: STATUS.waiting, icon: CalendarClock, text: `${expiring} ${expiring === 1 ? "lotto in scadenza" : "lotti in scadenza"} nei prossimi giorni`, onClick: () => onExpiring("in-scadenza") });
  if (openNc.length > 0) alerts.push({ key: "nc", color: STATUS.waiting, icon: AlertTriangle, text: `${openNc.length} ${openNc.length === 1 ? "non conformità aperta" : "non conformità aperte"}`, onClick: onOpenNc });
  return alerts;
}

function AppShell() {
  const session = useStaffSession();
  const [area, setArea] = useUrlState("sezione", null);
  const [registerId, setRegisterId] = useUrlState("registro", null);
  const [lotFilter, setLotFilter] = useUrlState("filtro", null);
  const [modules, setModules] = useState({});
  const ready = session.status === "ready";
  const canAdmin = ready && session.role === "admin";
  const canOperate = ready && (session.role === "operatore" || session.role === "admin");

  useEffect(() => (ready ? subscribeModules(setModules, (err) => console.error("[app] Errore moduli:", err)) : undefined), [ready]);

  const go = (nextArea, extra = {}) => {
    setRegisterId(extra.registro ?? null, { replace: true });
    setLotFilter(extra.filtro ?? null, { replace: true });
    setArea(nextArea);
  };

  const alerts = useDashboardAlerts(canOperate, {
    onExpiring: (filtro) => go("lotti", { filtro }),
    onOpenNc: () => go("registro", { registro: "nonconformita" }),
  });

  const registerTiles = (groupId) => REGISTERS
    .filter((r) => r.group === groupId && isModuleEnabled(modules, r.id))
    .map((r) => ({ key: `registro:${r.id}`, label: r.label, icon: registerIcon(r.icon), area: "registro", registro: r.id }));

  const groups = [
    {
      id: "quotidiani", label: REGISTER_GROUPS.find((g) => g.id === "quotidiani").label,
      items: canOperate ? [
        { key: "temperature", label: "Temperature frigo", icon: Thermometer, area: "temperature" },
        { key: "pulizie", label: "Pulizia e sanificazione", icon: SprayCan, area: "pulizie" },
        ...registerTiles("quotidiani"),
      ] : [],
    },
    {
      id: "merci", label: REGISTER_GROUPS.find((g) => g.id === "merci").label,
      items: canOperate ? [
        ...registerTiles("merci"),
        { key: "produzioni", label: "Produzioni ed etichette", icon: ChefHat, area: "produzioni" },
        { key: "lotti", label: "Lotti, scadenze, tracciabilità", icon: Boxes, area: "lotti" },
      ] : [],
    },
    { id: "gestione", label: REGISTER_GROUPS.find((g) => g.id === "gestione").label, items: canOperate ? registerTiles("gestione") : [] },
    {
      id: "admin", label: "Amministrazione",
      items: [
        canAdmin && { key: "anagrafica", label: "Anagrafica", icon: ShieldCheck, area: "anagrafica" },
        canAdmin && { key: "ricette", label: "Ricette", icon: BookMarked, area: "ricette" },
        canAdmin && { key: "report", label: "Esporta report", icon: FileDown, area: "report" },
        canAdmin && { key: "demo", label: "Dati demo", icon: Sparkles, area: "demo" },
        canOperate && { key: "guida", label: "Guida HACCP", icon: BookOpen, area: "guida" },
        ready && { key: "profilo", label: "Profilo", icon: UserCircle, area: "profilo" },
      ].filter(Boolean),
    },
  ];

  if (session.status === "loading") return <StaffLoadingScreen />;
  if (session.status === "signed-out") return <StaffLoginScreen />;
  if (session.status === "no-role") {
    return (
      <StaffMessageScreen
        title="Account senza ruolo"
        message="Il tuo account non ha ancora un ruolo assegnato. Contatta l'amministratore per essere abilitato."
        onLogout={staffLogout}
      />
    );
  }
  if (!canAdmin && !canOperate) {
    return (
      <StaffMessageScreen
        title="Accesso non consentito"
        message="Questo account non è abilitato per nessuna area."
        onLogout={staffLogout}
      />
    );
  }

  const onBack = () => go(null);
  const dashboard = <Dashboard session={session} groups={groups} alerts={alerts} onChoose={(opt) => go(opt.area, { registro: opt.registro })} />;

  return (
    <Suspense fallback={<StaffLoadingScreen />}>
      {(() => {
        switch (area) {
          case "temperature": return canOperate ? <TemperatureCheck onBack={onBack} /> : dashboard;
          case "pulizie": return canOperate ? <CleaningPlan onBack={onBack} /> : dashboard;
          case "registro": return canOperate && registerId ? <RegisterView key={registerId} registerId={registerId} onBack={onBack} /> : dashboard;
          case "produzioni": return canOperate ? <Production onBack={onBack} /> : dashboard;
          case "lotti": return canOperate ? <Traceability key={lotFilter || "default"} initialFilter={lotFilter || "disponibili"} onBack={onBack} /> : dashboard;
          case "guida": return canOperate ? <Guide onBack={onBack} /> : dashboard;
          case "anagrafica": return canAdmin ? <Admin onBack={onBack} /> : dashboard;
          case "ricette": return canAdmin ? <Recipes onBack={onBack} /> : dashboard;
          case "report": return canAdmin ? <Report onBack={onBack} /> : dashboard;
          case "demo": return canAdmin ? <DemoData onBack={onBack} /> : dashboard;
          case "profilo": return <Profile onBack={onBack} />;
          default: return dashboard;
        }
      })()}
    </Suspense>
  );
}

// Schede separate aperte da Report.jsx ("/?print=1") e dalle etichette
// ("/?print=label"): leggono i dati già pronti da sessionStorage, senza
// aprire una propria sessione oltre a quella già usata per generarli.
function printMode() {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("print");
}

export default function App() {
  const mode = printMode();
  if (mode === "1" || mode === "label") {
    return (
      <Suspense fallback={<div style={FALLBACK_STYLE}>Caricamento…</div>}>
        {mode === "label" ? <Label /> : <PrintReport />}
      </Suspense>
    );
  }
  return <AppShell />;
}

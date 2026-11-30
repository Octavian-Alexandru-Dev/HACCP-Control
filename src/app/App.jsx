// App shell: login/role gating, dashboard, and area routing. Everything
// here is staff-only (no public customer-facing view, unlike the digital
// menu project) — session gating lives at the top instead of splitting a
// light public bundle from a heavy staff one.
//
// Navigation is URL-driven (useUrlState, no router): ?sezione=<area>, plus
// &registro=<id> for the declarative registers (registers.js, including
// the ones defined by the restaurant's HACCP manual, plan.js),
// &controllo=<id> when a register is opened from a scheduled control,
// &fascia=<momento> for the temperature check, &filtro=<…> for lots and
// &scheda=piano to land on the plan import in Impostazioni — so every screen
// is reachable from a bookmark and the browser's Back button works.
//
// Lazy imports carry an explicit .jsx extension: macOS filesystems are
// case-insensitive and "./DemoData" resolved to demoData.js (blank page).
import React, { Suspense, lazy, useEffect, useState } from "react";
import {
  ShieldCheck, Thermometer, SprayCan, FileDown, UserCircle, ChefHat, Boxes, BookOpen, BookMarked, BookText, Package, Receipt, Settings as SettingsIcon,
} from "lucide-react";
import { useUrlState, FALLBACK_STYLE, useWide } from "../ui/shared";
import { AppLayout } from "./Navigation";
import {
  useStaffSession, StaffLoginScreen, StaffMessageScreen, StaffLoadingScreen, staffLogout,
} from "../staff/staff-shared";
import { allRegisters, REGISTER_GROUPS } from "../core/registers";
import { registerIcon } from "../ui/icons";
import { subscribeModules, isModuleEnabled } from "../features/settings/settings";
import { usePlanDoc, planCustomRegisters } from "../features/plan/plan";
import { MOMENT_TO_SLOT } from "../core/schedule";
import { useDemoTools, useInstallMode } from "./installMode";
import InstallBanner from "./InstallBanner.jsx";
import SyncBanner from "./SyncBanner.jsx";
import { applyAppearance } from "../ui/appearance";

const Dashboard = lazy(() => import("../features/dashboard/Dashboard.jsx"));
const TemperatureCheck = lazy(() => import("../features/temperature/TemperatureCheck.jsx"));
const CleaningPlan = lazy(() => import("../features/cleaning/CleaningPlan.jsx"));
const Admin = lazy(() => import("../features/admin/Admin.jsx"));
const Report = lazy(() => import("../features/report/Report.jsx"));
const Profile = lazy(() => import("../staff/Profile.jsx"));
const PrintReport = lazy(() => import("../features/report/PrintReport.jsx"));
const PrintPlan = lazy(() => import("../features/plan/PrintPlan.jsx"));
const RegisterView = lazy(() => import("../features/registers/RegisterView.jsx"));
const Production = lazy(() => import("../features/traceability/Production.jsx"));
const Traceability = lazy(() => import("../features/traceability/Traceability.jsx"));
const Recipes = lazy(() => import("../features/catalog/Recipes.jsx"));
const Guide = lazy(() => import("../features/guide/Guide.jsx"));
const Label = lazy(() => import("../features/traceability/Label.jsx"));
const PlanView = lazy(() => import("../features/plan/PlanView.jsx"));
const Products = lazy(() => import("../features/catalog/Products.jsx"));
const Settings = lazy(() => import("../features/settings/Settings.jsx"));
const DemoData = lazy(() => import("../features/demo/DemoData.jsx"));
const ReceiptPreview = lazy(() => import("../features/receipt/ReceiptPreview.jsx"));

function AppShell() {
  const session = useStaffSession();
  const [area, setArea] = useUrlState("sezione", null);
  const [registerId, setRegisterId] = useUrlState("registro", null);
  const [controlId, setControlId] = useUrlState("controllo", null);
  const [moment, setMoment] = useUrlState("fascia", null);
  const [lotFilter, setLotFilter] = useUrlState("filtro", null);
  const [tab, setTab] = useUrlState("scheda", null);
  const [modules, setModules] = useState({});
  const ready = session.status === "ready";
  const canAdmin = ready && session.role === "admin";
  const canOperate = ready && (session.role === "operatore" || session.role === "admin");
  const planDoc = usePlanDoc(ready);
  const installMode = useInstallMode(ready);
  const demoTools = useDemoTools(ready);
  const wide = useWide();
  const customDefs = planCustomRegisters(planDoc);

  // Tema personale salvato sull'account: vince su quello ricordato dal
  // dispositivo (es. tablet condiviso, dopo che un collega ha cambiato tema).
  const savedAppearance = ready ? session.appearance : null;
  useEffect(() => { if (savedAppearance) applyAppearance(savedAppearance); }, [savedAppearance?.theme, savedAppearance?.mode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => (ready ? subscribeModules(setModules, (err) => console.error("[app] Errore moduli:", err)) : undefined), [ready]);

  const go = (nextArea, extra = {}) => {
    setRegisterId(extra.registro ?? null, { replace: true });
    setControlId(extra.controllo ?? null, { replace: true });
    setMoment(extra.fascia ?? null, { replace: true });
    setLotFilter(extra.filtro ?? null, { replace: true });
    setTab(extra.scheda ?? null, { replace: true });
    setArea(nextArea);
  };

  // I registri personalizzati del manuale sono sempre visibili: li ha
  // previsti il manuale, non c'è un piano commerciale che li escluda.
  const registerItems = (groupId) => allRegisters(customDefs)
    .filter((r) => r.group === groupId && (r.custom || isModuleEnabled(modules, r.id)))
    .map((r) => ({ key: `registro:${r.id}`, label: r.label, icon: registerIcon(r.icon), area: "registro", registro: r.id }));

  const groups = [
    {
      id: "quotidiani", label: REGISTER_GROUPS.find((g) => g.id === "quotidiani").label,
      items: canOperate ? [
        { key: "temperature", label: "Temperature frigo", icon: Thermometer, area: "temperature" },
        { key: "pulizie", label: "Pulizia e sanificazione", icon: SprayCan, area: "pulizie" },
        ...registerItems("quotidiani"),
      ] : [],
    },
    {
      id: "merci", label: REGISTER_GROUPS.find((g) => g.id === "merci").label,
      items: canOperate ? [
        ...registerItems("merci"),
        { key: "produzioni", label: "Produzioni ed etichette", icon: ChefHat, area: "produzioni" },
        { key: "lotti", label: "Lotti, scadenze, tracciabilità", icon: Boxes, area: "lotti" },
        ...(canAdmin ? [{ key: "articoli", label: "Articoli di magazzino", icon: Package, area: "articoli" }] : []),
      ] : [],
    },
    { id: "gestione", label: REGISTER_GROUPS.find((g) => g.id === "gestione").label, items: canOperate ? registerItems("gestione") : [] },
    {
      id: "admin", label: "Piano e amministrazione",
      items: [
        canOperate && { key: "piano", label: "Piano HACCP", icon: BookText, area: "piano" },
        canAdmin && { key: "anagrafica", label: "Anagrafica", icon: ShieldCheck, area: "anagrafica" },
        canAdmin && { key: "ricette", label: "Ricette", icon: BookMarked, area: "ricette" },
        canAdmin && { key: "report", label: "Esporta report", icon: FileDown, area: "report" },
        canOperate && { key: "scontrino", label: "Scontrino stato HACCP", icon: Receipt, area: "scontrino" },
        canOperate && { key: "guida", label: "Guida HACCP", icon: BookOpen, area: "guida" },
        ready && { key: "profilo", label: "Profilo", icon: UserCircle, area: "profilo" },
        ready && { key: "impostazioni", label: "Impostazioni", icon: SettingsIcon, area: "impostazioni", pinned: true },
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
  const dashboard = <Dashboard session={session} groups={groups} modules={modules} planDoc={planDoc} canAdmin={canAdmin} go={go} />;

  // Voce attiva nella barra laterale.
  const activeKey = !area ? "home" : area === "registro" ? `registro:${registerId}` : area;

  return (
    <Suspense fallback={<StaffLoadingScreen />}>
      <SyncBanner />
      <AppLayout wide={wide} groups={groups} activeKey={activeKey} session={session} onChoose={(opt) => go(opt.area, { registro: opt.registro })}>
      {installMode && <InstallBanner canAdmin={canAdmin} onOpen={() => go("impostazioni")} />}
      {(() => {
        switch (area) {
          case "temperature": return canOperate ? <TemperatureCheck key={moment || "-"} initialSlot={moment ? MOMENT_TO_SLOT[moment] : null} onBack={onBack} /> : dashboard;
          case "pulizie": return canOperate ? <CleaningPlan onBack={onBack} /> : dashboard;
          case "registro": return canOperate && registerId ? <RegisterView key={`${registerId}:${controlId || ""}`} registerId={registerId} controlId={controlId} planDoc={planDoc} onBack={onBack} /> : dashboard;
          case "produzioni": return canOperate ? <Production onBack={onBack} /> : dashboard;
          case "lotti": return canOperate ? <Traceability key={lotFilter || "default"} initialFilter={lotFilter || "disponibili"} planDoc={planDoc} onBack={onBack} /> : dashboard;
          case "guida": return canOperate ? <Guide onBack={onBack} /> : dashboard;
          case "scontrino": return canOperate ? <ReceiptPreview planDoc={planDoc} modules={modules} onBack={onBack} /> : dashboard;
          case "piano": return canOperate ? <PlanView planDoc={planDoc} canAdmin={canAdmin} go={go} onBack={onBack} /> : dashboard;
          // Il vecchio indirizzo dell'importazione (Anagrafica → piano) porta in Impostazioni.
          case "anagrafica": return canAdmin
            ? (tab === "piano" ? <Settings groups={groups} session={session} planDoc={planDoc} focusPlan onBack={onBack} onOpenDemo={() => go("demo")} /> : <Admin onBack={onBack} />)
            : dashboard;
          case "ricette": return canAdmin ? <Recipes onBack={onBack} /> : dashboard;
          case "articoli": return canAdmin ? <Products onBack={onBack} /> : dashboard;
          case "report": return canAdmin ? <Report onBack={onBack} planDoc={planDoc} /> : dashboard;
          case "profilo": return <Profile onBack={onBack} />;
          case "impostazioni": return <Settings groups={groups} session={session} planDoc={planDoc} focusPlan={tab === "piano"} onBack={onBack} onOpenDemo={() => go("demo")} />;
          // Dati demo: pagina secondaria di Impostazioni, solo admin e solo
          // in ambiente di demo (env.js) o in modalità installazione
          // (installMode.js). Altrove l'URL porta alla home.
          case "demo": return canAdmin && demoTools ? <DemoData onBack={() => go("impostazioni")} /> : dashboard;
          default: return dashboard;
        }
      })()}
      </AppLayout>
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
  if (mode === "1" || mode === "label" || mode === "piano") {
    return (
      <Suspense fallback={<div style={FALLBACK_STYLE}>Caricamento…</div>}>
        {mode === "label" ? <Label /> : mode === "piano" ? <PrintPlan /> : <PrintReport />}
      </Suspense>
    );
  }
  return <AppShell />;
}

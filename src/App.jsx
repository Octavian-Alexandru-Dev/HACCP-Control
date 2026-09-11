// App shell: login/role gating, dashboard, and area routing. Everything
// here is staff-only (no public customer-facing view, unlike the digital
// menu project) — session gating lives at the top instead of splitting a
// light public bundle from a heavy staff one.
import React, { Suspense, lazy } from "react";
import { ShieldCheck, Thermometer, SprayCan, FileDown, UserCircle, LogOut, Sparkles } from "lucide-react";
import {
  Logo, TYPE, useUrlState, FALLBACK_STYLE,
} from "./shared";
import {
  useStaffSession, StaffLoginScreen, StaffMessageScreen, StaffLoadingScreen, staffLogout,
} from "./staff-shared";

const TemperatureCheck = lazy(() => import("./TemperatureCheck"));
const CleaningPlan = lazy(() => import("./CleaningPlan"));
const Admin = lazy(() => import("./Admin"));
const Report = lazy(() => import("./Report"));
const DemoData = lazy(() => import("./DemoData"));
const Profile = lazy(() => import("./Profile"));
const PrintReport = lazy(() => import("./PrintReport"));

const TODAY_LABEL = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric", month: "long" });

function Dashboard({ session, options, onChoose }) {
  return (
    <div className="hc-root" style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", padding: "48px 24px 24px", gap: 26 }}>
      <Logo size={28} />
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: TYPE.heading, fontWeight: 700 }}>Ciao, {session.name}</div>
        <div style={{ fontSize: TYPE.body, color: "var(--ink-soft)", marginTop: 4, textTransform: "capitalize" }}>
          {TODAY_LABEL.format(new Date())}
        </div>
      </div>

      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", justifyContent: "center", maxWidth: 560 }}>
        {options.map((opt) => (
          <button
            key={opt.key}
            onClick={() => onChoose(opt.key)}
            className="hc-btn hc-card"
            style={{
              display: "flex", flexDirection: "column", alignItems: "center", gap: 8,
              width: 150, padding: "26px 16px", cursor: "pointer",
            }}
          >
            <opt.icon size={28} color="var(--primary)" />
            <span style={{ fontSize: TYPE.small, fontWeight: 600, textAlign: "center" }}>{opt.label}</span>
          </button>
        ))}
      </div>

      <button onClick={staffLogout} className="hc-btn" style={{ background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer", fontSize: TYPE.small, display: "flex", alignItems: "center", gap: 6 }}>
        <LogOut size={13} /> Esci
      </button>
    </div>
  );
}

function AppShell() {
  const session = useStaffSession();
  const [area, setArea] = useUrlState("sezione", null);

  const canAdmin = session.status === "ready" && session.role === "admin";
  const canOperate = session.status === "ready" && (session.role === "operatore" || session.role === "admin");

  const options = [
    canOperate && { key: "temperature", label: "Registro temperature", icon: Thermometer },
    canOperate && { key: "pulizie", label: "Piano di pulizia", icon: SprayCan },
    canAdmin && { key: "anagrafica", label: "Anagrafica", icon: ShieldCheck },
    canAdmin && { key: "report", label: "Esporta report", icon: FileDown },
    canAdmin && { key: "demo", label: "Dati demo", icon: Sparkles },
    session.status === "ready" && { key: "profilo", label: "Profilo", icon: UserCircle },
  ].filter(Boolean);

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

  const onBack = () => setArea(null);

  return (
    <Suspense fallback={<StaffLoadingScreen />}>
      {(() => {
        switch (area) {
          case "temperature": return canOperate ? <TemperatureCheck onBack={onBack} /> : <Dashboard session={session} options={options} onChoose={setArea} />;
          case "pulizie": return canOperate ? <CleaningPlan onBack={onBack} /> : <Dashboard session={session} options={options} onChoose={setArea} />;
          case "anagrafica": return canAdmin ? <Admin onBack={onBack} /> : <Dashboard session={session} options={options} onChoose={setArea} />;
          case "report": return canAdmin ? <Report onBack={onBack} /> : <Dashboard session={session} options={options} onChoose={setArea} />;
          case "demo": return canAdmin ? <DemoData onBack={onBack} /> : <Dashboard session={session} options={options} onChoose={setArea} />;
          case "profilo": return <Profile onBack={onBack} />;
          default: return <Dashboard session={session} options={options} onChoose={setArea} />;
        }
      })()}
    </Suspense>
  );
}

// Scheda separata aperta da Report.jsx solo per mostrare l'anteprima di
// stampa (window.open("/?print=1")): non apre una propria sessione
// Firebase Auth/Firestore oltre a quella già usata per generare i dati,
// legge il report già pronto da sessionStorage (vedi PrintReport.jsx).
function isPrintMode() {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("print") === "1";
}

export default function App() {
  if (isPrintMode()) {
    return (
      <Suspense fallback={<div style={FALLBACK_STYLE}>Caricamento…</div>}>
        <PrintReport />
      </Suspense>
    );
  }
  return <AppShell />;
}

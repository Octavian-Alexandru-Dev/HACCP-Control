// Impostazioni personali: aspetto dell'app (gli stessi temi del menù
// digitale + chiaro/scuro/automatico, themes.js) e menu laterale (ordine
// delle voci e voci nascoste, Navigation.jsx). Valgono per l'account di
// chi le cambia: ognuno sistema la propria app senza toccare quella degli
// altri. Ogni scelta si applica e si salva subito, senza pulsante "Salva".
import React, { useEffect, useState, lazy, Suspense } from "react";
import { Palette, PanelLeft, Check, Sparkles } from "lucide-react";
import { TopBar, TYPE, SPACE } from "../../ui/shared";
import { NavPrefsEditor } from "../../app/Navigation";
import { useAppearance } from "../../ui/appearance";
import { saveAppearance, saveDemoMode } from "../../staff/staffProfile";
import { DEMO_TOOLS } from "../../app/env";

const DemoData = lazy(() => import("../demo/DemoData.jsx"));
import { THEMES, MODES, themeTokens } from "../../ui/themes";

function usePrefersDark() {
  const query = typeof window !== "undefined" ? window.matchMedia?.("(prefers-color-scheme: dark)") : null;
  const [dark, setDark] = useState(!!query?.matches);
  useEffect(() => {
    if (!query) return undefined;
    const onChange = (e) => setDark(e.matches);
    query.addEventListener?.("change", onChange);
    return () => query.removeEventListener?.("change", onChange);
  }, [query]);
  return dark;
}

function Section({ icon: Icon, title, hint, children }) {
  return (
    <section className="hc-card" aria-label={title} style={{ padding: SPACE.lg }}>
      <h2 className="hc-display" style={{ fontSize: TYPE.lead + 1, margin: 0, display: "flex", alignItems: "center", gap: SPACE.sm }}>
        <Icon size={18} color="var(--accent)" /> {title}
      </h2>
      {hint && <p style={{ fontSize: TYPE.small, color: "var(--ink-soft)", margin: `${SPACE.xs}px 0 ${SPACE.lg}px` }}>{hint}</p>}
      {children}
    </section>
  );
}

function Label({ id, children }) {
  return (
    <div id={id} style={{ fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)", fontWeight: 600, marginBottom: SPACE.sm }}>
      {children}
    </div>
  );
}

// Anteprima del tema con i suoi colori veri (non quelli dell'app attuale).
function ThemeCard({ id, theme, scheme, active, onChoose }) {
  const c = themeTokens(id, scheme);
  return (
    <button
      type="button" role="radio" aria-checked={active} onClick={onChoose} className="hc-btn"
      data-testid={`theme-${id}`}
      style={{
        textAlign: "left", cursor: "pointer", padding: 0, borderRadius: 12, overflow: "hidden",
        border: active ? "2px solid var(--accent)" : "1px solid var(--line)", background: c.card, color: c.ink,
        minHeight: 104, display: "flex", flexDirection: "column",
      }}
    >
      <div style={{ background: c.bg, padding: "12px 12px 10px", display: "flex", gap: 6, alignItems: "center", borderBottom: `1px solid ${c.line}` }}>
        <span aria-hidden style={{ width: 22, height: 22, borderRadius: 6, background: c.primary }} />
        <span aria-hidden style={{ width: 22, height: 22, borderRadius: 6, background: c.accent }} />
        <span aria-hidden style={{ width: 22, height: 22, borderRadius: 6, background: c.bgAlt, border: `1px solid ${c.line}` }} />
        {active && <Check size={16} color={c.accent} style={{ marginLeft: "auto" }} />}
      </div>
      <div style={{ padding: "10px 12px 12px" }}>
        <div style={{ fontFamily: theme.fontDisplay, fontStyle: theme.italic ? "italic" : "normal", fontWeight: 700, fontSize: TYPE.bodyLg }}>{theme.name}</div>
        <div style={{ fontFamily: theme.fontBody, fontSize: TYPE.tiny, color: c.inkSoft, marginTop: 2 }}>
          {theme.darkOnly ? "Sempre scuro" : "Testo di esempio"}
        </div>
      </div>
    </button>
  );
}

// Modalità demo (solo admin, solo ambiente di demo): finché è attiva si
// possono modificare e cancellare tutte le voci, e compaiono gli strumenti
// per generare e ripulire i dati demo. Fuori dalla demo le voci si
// correggono solo dall'autore entro 15 minuti (firestore.rules).
function DemoModeSection({ session }) {
  const [on, setOn] = useState(session.demoMode);
  const [error, setError] = useState("");
  useEffect(() => { setOn(session.demoMode); }, [session.demoMode]);
  const toggle = (next) => {
    setOn(next);
    setError("");
    saveDemoMode(session.user.uid, next).catch((err) => {
      console.error("[impostazioni] Modalità demo non salvata:", err);
      setOn(!next);
      setError("Modalità demo non cambiata. Riprova.");
    });
  };
  return (
    <Section icon={Sparkles} title="Modalità demo" hint="Solo nell'ambiente di demo, mai nel progetto del locale. Attiva: puoi modificare e cancellare qualsiasi voce dei registri e generare dati di prova. Spenta: le voci si correggono solo da chi le ha registrate, entro 15 minuti.">
      <label style={{ display: "flex", alignItems: "center", gap: SPACE.sm, fontSize: TYPE.body, cursor: "pointer", minHeight: 44 }}>
        <input type="checkbox" role="switch" checked={on} onChange={(e) => toggle(e.target.checked)} style={{ width: 22, height: 22 }} />
        Modalità demo attiva
      </label>
      {error && <p role="alert" style={{ fontSize: TYPE.small, color: "var(--danger)", margin: `${SPACE.sm}px 0 0` }}>{error}</p>}
      {on && (
        <div style={{ marginTop: SPACE.lg }}>
          <Suspense fallback={null}><DemoData embedded /></Suspense>
        </div>
      )}
    </Section>
  );
}

export default function Settings({ groups, session, onBack }) {
  const appearance = useAppearance();
  const prefersDark = usePrefersDark();
  const [error, setError] = useState("");
  const scheme = appearance.mode === "auto" ? (prefersDark ? "dark" : "light") : appearance.mode;
  const darkOnly = !!THEMES[appearance.theme]?.darkOnly;

  const choose = (next) => {
    setError("");
    saveAppearance(session.user.uid, { ...appearance, ...next })
      .catch((err) => { console.error("[impostazioni] Salvataggio non riuscito:", err); setError("Scelta applicata su questo dispositivo, ma non salvata sul tuo account."); });
  };

  return (
    <div className="hc-root">
      <TopBar title="Impostazioni" onBack={onBack} />
      <div style={{ maxWidth: 760, margin: "0 auto", padding: SPACE.lg, display: "flex", flexDirection: "column", gap: SPACE.lg }}>
        <p style={{ fontSize: TYPE.small, color: "var(--ink-soft)", margin: 0 }}>
          Valgono solo per il tuo account ({session.name}) e si salvano subito.
        </p>

        <Section icon={Palette} title="Aspetto" hint="Gli stessi temi del menù digitale. I report PDF e le etichette restano sempre su bianco.">
          <Label id="theme-label">Tema</Label>
          <div role="radiogroup" aria-labelledby="theme-label" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: SPACE.md, marginBottom: SPACE.xl }}>
            {Object.entries(THEMES).map(([id, theme]) => (
              <ThemeCard key={id} id={id} theme={theme} scheme={scheme} active={appearance.theme === id} onChoose={() => choose({ theme: id })} />
            ))}
          </div>

          <Label id="mode-label">Chiaro o scuro</Label>
          <div role="radiogroup" aria-labelledby="mode-label" style={{ display: "flex", gap: SPACE.sm, flexWrap: "wrap" }}>
            {MODES.map((m) => {
              const active = appearance.mode === m.id;
              return (
                <button
                  key={m.id} type="button" role="radio" aria-checked={active} disabled={darkOnly}
                  onClick={() => choose({ mode: m.id })} className="hc-btn"
                  style={{
                    minHeight: 48, padding: "0 16px", borderRadius: 10, cursor: "pointer", fontSize: TYPE.body,
                    border: active ? "2px solid var(--accent)" : "1px solid var(--line)",
                    background: active ? "var(--bg-alt)" : "var(--card)", color: "var(--ink)", fontWeight: active ? 700 : 400,
                  }}
                >
                  {m.label}{m.hint && <span style={{ fontWeight: 400, color: "var(--ink-soft)", fontSize: TYPE.small }}> · {m.hint}</span>}
                </button>
              );
            })}
          </div>
          {darkOnly && (
            <p style={{ fontSize: TYPE.small, color: "var(--ink-soft)", margin: `${SPACE.sm}px 0 0` }}>
              {THEMES[appearance.theme].name} è un tema scuro: la scelta chiaro/scuro vale per gli altri temi.
            </p>
          )}
          {error && <p role="alert" style={{ fontSize: TYPE.small, color: "var(--danger)", margin: `${SPACE.sm}px 0 0` }}>{error}</p>}
        </Section>

        <Section icon={PanelLeft} title="Menu laterale" hint="Sposta le voci più in alto o più in basso nel loro gruppo, oppure nascondile. Una voce nascosta resta raggiungibile dalla Home.">
          <NavPrefsEditor groups={groups} session={session} />
        </Section>

        {DEMO_TOOLS && session.role === "admin" && <DemoModeSection session={session} />}
      </div>
    </div>
  );
}

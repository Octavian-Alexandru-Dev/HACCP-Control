// Impostazioni personali: aspetto dell'app (gli stessi temi del menù
// digitale + chiaro/scuro/automatico, themes.js) e menu laterale (ordine
// delle voci e voci nascoste, Navigation.jsx). Valgono per l'account di
// chi le cambia: ognuno sistema la propria app senza toccare quella degli
// altri. Ogni scelta si applica e si salva subito, senza pulsante "Salva".
// Sotto, solo per gli admin, ciò che vale per tutto il locale: il manuale
// HACCP (PlanImport.jsx) e i dati demo.
import React, { useEffect, useState } from "react";
import { Palette, PanelLeft, Check, Sparkles, ShieldCheck, Bell } from "lucide-react";
import { TopBar, SecondaryButton, TYPE, SPACE } from "../../ui/shared";
import { NavPrefsEditor } from "../../app/Navigation";
import { useAppearance } from "../../ui/appearance";
import { saveAppearance } from "../../staff/staffProfile";
import { DEMO_TOOLS } from "../../app/env";
import { useInstallMode, endInstallMode } from "../../app/installMode";
import PlanImport from "../plan/PlanImport.jsx";
import {
  pushSupported, needsHomeScreen, permission, deviceEnabled, enablePush, disablePush, testOnThisDevice,
  subscribePushDevices, currentDeviceId,
} from "../push/push";
import { ALARM_HOURS } from "../../core/pushAlarms.js";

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

// Dati demo (solo admin): nell'ambiente di demo, o nel progetto del locale
// in modalità installazione (app/installMode.js), porta alla pagina
// secondaria con modalità demo e generatore (DemoData.jsx). In modalità
// installazione c'è anche "Termina installazione": rimuove i dati demo e
// rimette i registri sotto protezione. Altrimenti spiega perché il
// generatore non c'è: letture inventate finirebbero nei registri da
// mostrare all'ASL.
function DemoSection({ onOpenDemo, session }) {
  const install = useInstallMode(true);
  const tools = DEMO_TOOLS || install;
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const end = () => {
    setBusy(true);
    setError("");
    endInstallMode(session.user.uid)
      .then((deleted) => { setConfirming(false); setMessage(`Installazione terminata: ${deleted} ${deleted === 1 ? "voce demo rimossa" : "voci demo rimosse"}. I registri sono di nuovo protetti.`); })
      .catch((err) => { console.error("[installazione] Termine non riuscito:", err); setError("Installazione non terminata: controlla la connessione e riprova."); })
      .finally(() => setBusy(false));
  };

  const hint = install
    ? "Modalità installazione attiva: puoi generare dati demo anche qui, e le voci dei registri si possono modificare e cancellare. Terminala prima di usare l'app per i controlli veri."
    : DEMO_TOOLS
      ? "Per presentare l'app: genera temperature, pulizie e registri plausibili su un periodo a scelta, poi rimuovili in blocco."
      : "Il generatore di dati demo esiste solo nell'ambiente di demo (emulatore o sito demo con un suo progetto Firebase). Qui i dati sono quelli veri del locale: letture inventate finirebbero nei registri da mostrare all'ASL.";

  return (
    <Section icon={Sparkles} title="Dati demo" hint={hint}>
      <div style={{ display: "flex", flexDirection: "column", gap: SPACE.md, alignItems: "flex-start" }}>
        {tools && <SecondaryButton onClick={onOpenDemo}><Sparkles size={15} /> Apri i dati demo</SecondaryButton>}
        {install && !confirming && (
          <SecondaryButton onClick={() => { setMessage(""); setConfirming(true); }} style={{ borderColor: "var(--danger)", color: "var(--danger)" }}>
            <ShieldCheck size={15} /> Termina installazione
          </SecondaryButton>
        )}
        {install && confirming && (
          <div role="group" aria-label="Conferma termine installazione" style={{ border: "1.5px solid var(--danger)", borderRadius: 10, padding: SPACE.md, display: "flex", flexDirection: "column", gap: SPACE.sm }}>
            <div style={{ fontSize: TYPE.body, fontWeight: 600 }}>Terminare l'installazione?</div>
            <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)" }}>
              Si tolgono solo le registrazioni generate come demo (temperature, pulizie e registri inventati).
              Restano anagrafica (zone, apparecchi, pulizie, fornitori), piano HACCP, account, firme, impostazioni e
              tutto quello registrato a mano. Da lì le voci dei registri non si potranno più cancellare né modificare dopo 15 minuti.
              Per riattivarla serve la console Firebase.
            </div>
            <div style={{ display: "flex", gap: SPACE.sm, flexWrap: "wrap" }}>
              <SecondaryButton onClick={end} disabled={busy} style={{ borderColor: "var(--danger)", color: "var(--danger)" }}>
                {busy ? "Rimozione in corso…" : "Sì, rimuovi i dati demo e termina"}
              </SecondaryButton>
              <SecondaryButton onClick={() => setConfirming(false)} disabled={busy}>Annulla</SecondaryButton>
            </div>
          </div>
        )}
        {message && <p role="status" style={{ fontSize: TYPE.small, margin: 0 }}>{message}</p>}
        {error && <p role="alert" style={{ fontSize: TYPE.small, color: "var(--danger)", margin: 0 }}>{error}</p>}
      </div>
    </Section>
  );
}

// Notifiche push degli allarmi (src/features/push/push.js): solo per i
// responsabili (admin), per dispositivo. Gli allarmi li manda
// scripts/push-alarms.js, programmato in .github/workflows/push-alarms.yml.
function PushSection({ session }) {
  const [on, setOn] = useState(null); // null = verifica in corso
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [devices, setDevices] = useState([]);
  const supported = pushSupported();
  const blocked = permission() === "denied";

  useEffect(() => { deviceEnabled().then(setOn); }, []);
  useEffect(() => subscribePushDevices(setDevices, (err) => console.error("[notifiche] Dispositivi non letti:", err)), []);

  const act = (fn, done) => {
    setBusy(true); setError(""); setMessage("");
    fn().then(done).catch((err) => {
      console.error("[notifiche]", err);
      setError(err?.message && !err.code ? err.message : "Non riuscito: controlla la connessione e riprova.");
    }).finally(() => setBusy(false));
  };
  const enable = () => act(() => enablePush(session), () => { setOn(true); setMessage("Attivate: gli allarmi arriveranno su questo dispositivo."); });
  const disable = () => act(disablePush, () => { setOn(false); setMessage("Disattivate su questo dispositivo."); });
  const test = () => act(testOnThisDevice, () => setMessage("Notifica di prova mostrata: se non la vedi, controlla le notifiche del sistema."));

  const mine = currentDeviceId();
  const hint = `Allarmi ai responsabili, solo se manca qualcosa: alle ${ALARM_HOURS.mattina} cosa è rimasto da fare ieri, alle ${ALARM_HOURS.sera} cosa resta da fare oggi. Si attivano su ogni telefono o computer che deve riceverli.`;

  return (
    <Section icon={Bell} title="Notifiche" hint={hint}>
      <div style={{ display: "flex", flexDirection: "column", gap: SPACE.md, alignItems: "flex-start" }}>
        <p data-testid="push-state" style={{ fontSize: TYPE.body, margin: 0, fontWeight: 600 }}>
          {!supported ? "Questo browser non riceve notifiche."
            : on === null ? "Verifica in corso…"
              : on ? "Attive su questo dispositivo." : blocked ? "Bloccate per questo sito nelle impostazioni del browser." : "Non attive su questo dispositivo."}
        </p>
        {supported && needsHomeScreen() && (
          <p style={{ fontSize: TYPE.small, color: "var(--ink-soft)", margin: 0 }}>
            Su iPhone e iPad: Condividi → «Aggiungi alla schermata Home», poi apri l'app da lì e attiva le notifiche.
          </p>
        )}
        {supported && on !== null && (
          <div style={{ display: "flex", gap: SPACE.sm, flexWrap: "wrap" }}>
            {on
              ? <SecondaryButton onClick={disable} disabled={busy}>Disattiva su questo dispositivo</SecondaryButton>
              : <SecondaryButton onClick={enable} disabled={busy}><Bell size={15} /> Attiva su questo dispositivo</SecondaryButton>}
            {on && <SecondaryButton onClick={test} disabled={busy}>Prova su questo dispositivo</SecondaryButton>}
          </div>
        )}
        {message && <p role="status" style={{ fontSize: TYPE.small, margin: 0 }}>{message}</p>}
        {error && <p role="alert" style={{ fontSize: TYPE.small, color: "var(--danger)", margin: 0 }}>{error}</p>}
        <div style={{ width: "100%" }}>
          <Label id="push-devices">Dispositivi che ricevono gli allarmi</Label>
          {devices.length === 0
            ? <p style={{ fontSize: TYPE.small, color: "var(--ink-soft)", margin: 0 }}>Nessuno ancora.</p>
            : (
              <ul aria-labelledby="push-devices" style={{ margin: 0, paddingLeft: SPACE.lg, fontSize: TYPE.small }}>
                {devices.map((d) => <li key={d.id}>{d.name || "—"} · {d.device || "dispositivo"}{d.id === mine ? " (questo)" : ""}</li>)}
              </ul>
            )}
        </div>
      </div>
    </Section>
  );
}

export default function Settings({ groups, session, planDoc, focusPlan = false, onBack, onOpenDemo }) {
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

        {session.role === "admin" && <PushSection session={session} />}

        {session.role === "admin" && (
          <>
            <h2 className="hc-display" style={{ fontSize: TYPE.heading, margin: `${SPACE.lg}px 0 0` }}>Per tutto il locale</h2>
            <p style={{ fontSize: TYPE.small, color: "var(--ink-soft)", margin: 0 }}>Solo gli amministratori le vedono; valgono per tutto il personale.</p>
            <PlanImport planDoc={planDoc} focus={focusPlan} />
            <DemoSection onOpenDemo={onOpenDemo} session={session} />
          </>
        )}
      </div>
    </div>
  );
}

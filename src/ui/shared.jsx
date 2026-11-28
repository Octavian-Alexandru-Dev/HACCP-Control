// Design tokens and small pieces shared across every screen.
//
// Visual identity aligned with the sibling digital-menu project
// (menu-masseria): same "Essenziale" theme the restaurant uses there
// (white background, near-black ink, Roboto, a single warm accent), same
// fixed STATUS colours and 48px touch targets of the till (src/TillUi.jsx).
// The two apps are one ecosystem for the same restaurant, so staff moving
// from the till to the HACCP tablet should feel at home.
//
// Palette built on the 60-30-10 rule (white dominant, neutral greys for
// text and hairlines, one accent) and checked against WCAG 2.1 AA on
// white: ink 17:1, ink-soft 7:1, accent #A14A22 6:1 (the menu's #B5602F
// is 4.49:1, a hair under the 4.5:1 threshold for text, hence the slightly
// deeper tone here). Dark mode is a neutral grey version of the same
// palette, for kitchens with dim light at closing time.
// Colors are exposed as CSS custom properties (see GlobalStyle) so dark mode
// is a media query, not a second copy of every value in JS.
// The palette above is the default; every user can pick one of the menu's
// themes and light/dark/automatic in Impostazioni (themes.js,
// appearance.js, Settings.jsx): GlobalStyle writes that theme's variables.
import React, { useState, useEffect, useCallback, useRef, useId } from "react";
import { ShieldCheck, ArrowLeft, LogOut, UtensilsCrossed } from "lucide-react";
import { useShell, MENU_STAFF_URL, TOP_BAR_HEIGHT } from "./shell";
import { useAppearance } from "./appearance";
import { appearanceCss, DEFAULT_THEME } from "./themes";

export const TOKENS = {
  bg: "var(--bg)",
  bgAlt: "var(--bg-alt)",
  card: "var(--card)",
  ink: "var(--ink)",
  inkSoft: "var(--ink-soft)",
  line: "var(--line)",
  primary: "var(--primary)",
  primaryInk: "var(--primary-ink)",
  accent: "var(--accent)",
  danger: "var(--danger)",
  dangerSoft: "var(--danger-soft)",
  radius: "var(--radius)",
};

// Fixed status palette, identical to the till's STATUS (menu-masseria
// src/TillUi.jsx): never tied to the theme and always paired with a label,
// so a state is never communicated by colour alone.
export const STATUS = {
  idle: "#7d7d7d",
  waiting: "#c77700",
  ok: "#2e7d4f",
  info: "#2f62a8",
  danger: "#b03a2e",
};

export const TOUCH = 48;

export const TYPE = {
  micro: 10, tiny: 11, small: 12.5, body: 14, bodyLg: 15,
  lead: 16, heading: 20, modalTitle: 22, display: 27,
};

export const SPACE = { xxs: 4, xs: 6, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 };

export const FONT_BODY = "'Roboto', system-ui, -apple-system, 'Segoe UI', sans-serif";
export const FONT_DISPLAY = FONT_BODY;

// Neutral color for the loading screen shown before GlobalStyle's CSS
// variables are guaranteed to be in the DOM.
export const FALLBACK_STYLE = { color: "#1A1A1A", fontFamily: FONT_BODY, background: "#FFFFFF" };

export function GlobalStyle() {
  const chosen = useAppearance();
  // Le schede di stampa (?print=…) restano sempre su bianco.
  const printing = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("print");
  const appearance = printing ? { theme: DEFAULT_THEME, mode: "light" } : chosen;
  useEffect(() => {
    document.documentElement.dataset.theme = appearance.theme;
    document.documentElement.dataset.mode = appearance.mode;
  }, [appearance.theme, appearance.mode]);
  return (
    <style>{`
      ${appearanceCss(appearance)}
      * { box-sizing: border-box; }
      body { margin: 0; background: var(--bg); }
      .hc-root {
        background: var(--bg);
        color: var(--ink);
        font-family: var(--font-body);
        min-height: 100vh;
      }
      .hc-display { font-family: var(--font-display); font-style: var(--display-style); font-weight: 700; letter-spacing: -0.3px; }
      .hc-card { background: var(--card); border: 1px solid var(--line); border-radius: var(--radius); }
      .hc-hairline { border: none; border-top: 1px solid var(--line); }
      .hc-btn { transition: transform .12s ease, filter .12s ease, background .15s ease; touch-action: manipulation; font-family: var(--font-body); }
      .hc-btn:hover:not(:disabled) { filter: brightness(1.06); }
      .hc-btn:active:not(:disabled) { transform: scale(0.97); }
      .hc-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      .hc-row { transition: background .15s ease; }
      .hc-row:hover { background: var(--bg-alt); }
      .hc-btn:focus-visible, .hc-row:focus-visible, a:focus-visible,
      input:focus-visible, textarea:focus-visible, select:focus-visible {
        outline: none;
        box-shadow: 0 0 0 2px var(--bg), 0 0 0 4px var(--accent);
      }
      .hc-fade-in { animation: hcFade .3s ease both; }
      @keyframes hcFade { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
      @media (prefers-reduced-motion: reduce) {
        .hc-fade-in { animation: none; }
        .hc-btn { transition: none; }
      }
      input, textarea, select {
        font-family: var(--font-body);
        color: var(--ink);
        background: var(--bg);
      }
      @media print {
        .hc-no-print { display: none !important; }
      }
    `}</style>
  );
}

export function Logo({ size = 22, withLabel = true }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: SPACE.sm }}>
      <ShieldCheck size={size} color="var(--accent)" strokeWidth={2.2} />
      {withLabel && (
        <span className="hc-display" style={{ fontSize: TYPE.heading, color: "var(--ink)" }}>
          HACCP Control
        </span>
      )}
    </div>
  );
}

/* ============================== NAVIGATION (browser history) ==============================
   Same helper as the digital menu (src/shared.jsx there): keeps a piece of
   state in sync with a query string parameter without pulling in a router. */
export function useUrlState(paramName, defaultValue) {
  const readValue = () => {
    if (typeof window === "undefined") return defaultValue;
    const params = new URLSearchParams(window.location.search);
    return params.has(paramName) ? params.get(paramName) : defaultValue;
  };

  const [value, setValue] = useState(readValue);
  const valueRef = useRef(value);
  useEffect(() => { valueRef.current = value; }, [value]);

  useEffect(() => {
    const onPopState = () => setValue(readValue());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setUrlValue = useCallback((next, { replace = false } = {}) => {
    const prev = valueRef.current;
    const resolved = typeof next === "function" ? next(prev) : next;
    if (typeof window !== "undefined" && resolved !== prev) {
      const url = new URL(window.location.href);
      if (resolved === defaultValue || resolved == null) {
        url.searchParams.delete(paramName);
      } else {
        url.searchParams.set(paramName, resolved);
      }
      window.history[replace ? "replaceState" : "pushState"](null, "", url);
    }
    valueRef.current = resolved;
    setValue(resolved);
  }, [paramName, defaultValue]);

  return [value, setUrlValue];
}

/* ============================== FORMATTING ============================== */
const DATE_FMT = new Intl.DateTimeFormat("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" });
const TIME_FMT = new Intl.DateTimeFormat("it-IT", { hour: "2-digit", minute: "2-digit" });
const DATETIME_FMT = new Intl.DateTimeFormat("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

// Firestore Timestamps arrive as Timestamp objects once synced, but a
// document just written locally (offline, or before the server round-trip)
// still has `createdAt: null` for the instant the write is pending — see
// serverTimestamp()'s documented behavior. Every caller that formats a date
// goes through these helpers instead of assuming a real Timestamp.
// A Timestamp that went through JSON (the print views get their data via
// sessionStorage) arrives as a plain { seconds, nanoseconds } object, and
// an unparseable value must never reach Intl.DateTimeFormat (it throws a
// RangeError and blanks the whole page).
export function toDate(value) {
  if (!value) return null;
  if (typeof value.toDate === "function") return value.toDate();
  if (typeof value === "object" && typeof value.seconds === "number") return new Date(value.seconds * 1000);
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}
// Ora di rilevazione di una registrazione: `recordedAt` (orologio del
// dispositivo, il momento in cui l'operatore ha misurato, valido anche
// offline) se c'è, altrimenti `createdAt` (ora del server alla ricezione).
// `createdAt` resta comunque salvato come prova di quando il dato è
// arrivato al server.
export function measuredAt(record) {
  return record?.recordedAt || record?.createdAt || null;
}

export function formatDate(value) {
  const d = toDate(value);
  return d ? DATE_FMT.format(d) : "—";
}
export function formatTime(value) {
  const d = toDate(value);
  return d ? TIME_FMT.format(d) : "—";
}
export function formatDateTime(value) {
  const d = toDate(value);
  return d ? DATETIME_FMT.format(d) : "in salvataggio…";
}

export function formatTemperature(value) {
  return `${Number(value).toFixed(1).replace(".", ",")} °C`;
}

/* ============================== SMALL UI PRIMITIVES ==============================
   Reused across Admin/TemperatureCheck/CleaningPlan/Report/Profile instead
   of each view rebuilding its own field/button markup. */
// Label linked to its control by id (htmlFor), not by wrapping: a <label>
// that wraps a <select> gives it the accessible name "Zona Scegli…" (label
// text + selected option), so screen readers — and getByLabel in the tests —
// saw a different name than the one on screen.
export function Field({ label, children }) {
  const autoId = useId();
  const child = React.Children.only(children);
  const id = child.props?.id || autoId;
  return (
    <div style={{ marginBottom: SPACE.lg }}>
      <label htmlFor={id} style={{ display: "block", fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)", marginBottom: 6 }}>
        {label}
      </label>
      {React.isValidElement(child) && typeof child.type !== "symbol" ? React.cloneElement(child, { id }) : child}
    </div>
  );
}

const inputStyle = {
  width: "100%", minHeight: 44, padding: "9px 12px", border: "1.5px solid var(--line)", borderRadius: 10, fontSize: TYPE.bodyLg,
};
export function TextInput(props) {
  return <input {...props} style={{ ...inputStyle, ...(props.style || {}) }} />;
}
export function Select(props) {
  return <select {...props} style={{ ...inputStyle, ...(props.style || {}) }} />;
}
export function TextArea(props) {
  return <textarea {...props} style={{ ...inputStyle, resize: "vertical", ...(props.style || {}) }} />;
}

export function PrimaryButton({ children, style, ...props }) {
  return (
    <button className="hc-btn" {...props} style={{
      minHeight: TOUCH, padding: "0 20px", background: "var(--primary)", color: "var(--primary-ink)",
      border: "none", borderRadius: 10, fontSize: TYPE.body, fontWeight: 600,
      cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 8, ...style,
    }}>
      {children}
    </button>
  );
}

export function SecondaryButton({ children, style, ...props }) {
  return (
    <button className="hc-btn" {...props} style={{
      minHeight: TOUCH, padding: "0 16px", background: "var(--card)", color: "var(--ink)",
      border: "1.5px solid var(--line)", borderRadius: 10, fontSize: TYPE.body,
      cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 8, ...style,
    }}>
      {children}
    </button>
  );
}

export function IconButton({ children, style, ...props }) {
  return (
    <button className="hc-btn" {...props} style={{
      minWidth: 40, minHeight: 40, padding: 8, background: "none", color: "var(--ink-soft)",
      border: "1px solid var(--line)", borderRadius: 10, cursor: "pointer",
      display: "inline-flex", alignItems: "center", justifyContent: "center", ...style,
    }}>
      {children}
    </button>
  );
}

export function EmptyState({ icon: Icon, title, message }) {
  return (
    <div style={{ textAlign: "center", padding: "48px 20px", color: "var(--ink-soft)" }}>
      {Icon && <Icon size={30} style={{ marginBottom: 10, opacity: 0.6 }} />}
      <div style={{ fontSize: TYPE.body, fontWeight: 600, color: "var(--ink)", marginBottom: 4 }}>{title}</div>
      {message && <div style={{ fontSize: TYPE.small }}>{message}</div>}
    </div>
  );
}

// Azione della barra in alto su telefono: icona sopra un'etichetta corta,
// come nel menù (PhoneApp.jsx, TopBarButton). href = collegamento.
export function BarAction({ icon: Icon, label, onClick, href }) {
  const style = {
    minWidth: 56, minHeight: TOUCH, padding: "2px 6px", borderRadius: 12, border: "none", background: "none",
    color: "var(--ink-soft)", fontSize: 12, fontWeight: 600, cursor: "pointer", flexShrink: 0, textDecoration: "none",
    display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2,
  };
  return href
    ? <a href={href} className="hc-btn" style={style}><Icon size={22} aria-hidden="true" /> {label}</a>
    : <button type="button" onClick={onClick} className="hc-btn" style={style}><Icon size={22} aria-hidden="true" /> {label}</button>;
}

// Su telefono (dentro PhoneShell) la barra in alto è quella del menù:
// titolo della sezione, chi è collegato, "Sala" (torna al menù) ed "Esci".
function PhoneTopBar({ title, onBack, right, shell }) {
  return (
    <header className="hc-no-print" data-testid="phone-top-bar" style={{
      position: "sticky", top: 0, zIndex: 20, background: "var(--card)", borderBottom: "1px solid var(--line)",
      padding: "env(safe-area-inset-top) 8px 0 12px",
    }}>
      <div style={{ height: TOP_BAR_HEIGHT, display: "flex", alignItems: "center", gap: 4 }}>
        {onBack && (
          <button type="button" onClick={onBack} aria-label="Torna indietro" className="hc-btn" style={{
            width: 44, height: 44, marginLeft: -6, border: "none", background: "none", borderRadius: 12, color: "var(--ink)",
            display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0,
          }}><ArrowLeft size={22} /></button>
        )}
        <div style={{ flex: 1, minWidth: 0, paddingLeft: onBack ? 0 : 4 }}>
          <div className="hc-display" style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</div>
          <div style={{ fontSize: 13, color: "var(--ink-soft)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {shell.name}{shell.roleLabel ? ` · ${shell.roleLabel}` : ""}
          </div>
        </div>
        {right}
        <BarAction href={MENU_STAFF_URL} icon={UtensilsCrossed} label="Sala" />
        <BarAction onClick={shell.onLogout} icon={LogOut} label="Esci" />
      </div>
    </header>
  );
}

export function TopBar({ title, onBack, right }) {
  const shell = useShell();
  if (shell?.phone) return <PhoneTopBar title={title} onBack={onBack} right={right} shell={shell} />;
  return (
    <div className="hc-no-print" style={{
      display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE.md,
      padding: "12px 16px", background: "var(--card)", borderBottom: "1px solid var(--line)",
      position: "sticky", top: 0, zIndex: 10,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: SPACE.md, minWidth: 0 }}>
        {onBack && (
          <IconButton onClick={onBack} aria-label="Torna indietro" style={{ flexShrink: 0 }}>
            ←
          </IconButton>
        )}
        <span className="hc-display" style={{ fontSize: TYPE.heading, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {title}
        </span>
      </div>
      {right && <div style={{ display: "flex", alignItems: "center", gap: SPACE.sm, flexShrink: 0 }}>{right}</div>}
    </div>
  );
}

// Badge di stato con testo sempre visibile (mai solo colore), stessa forma
// dello StatusPill della cassa del menù.
export function StatusPill({ color, children, style }) {
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 9px", borderRadius: 8,
      fontSize: TYPE.tiny, fontWeight: 700, color: "#fff", background: color, whiteSpace: "nowrap", ...style,
    }}>{children}</span>
  );
}

// Filtro a "pillole" (zone, registri, stato…), con lo stato selezionato
// esposto anche come aria-pressed per screen reader e test.
export function Chip({ selected, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className="hc-btn"
      style={{
        flexShrink: 0, minHeight: 40, padding: "0 16px", borderRadius: 20, fontSize: TYPE.small, fontWeight: 600, cursor: "pointer",
        border: `1.5px solid ${selected ? "var(--primary)" : "var(--line)"}`,
        background: selected ? "var(--primary)" : "var(--card)",
        color: selected ? "var(--primary-ink)" : "var(--ink)",
      }}
    >
      {children}
    </button>
  );
}

export function ChipRow({ children, style }) {
  return (
    <div style={{ display: "flex", gap: SPACE.xs, overflowX: "auto", paddingBottom: 2, marginBottom: SPACE.md, ...style }}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, right }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE.md, marginBottom: SPACE.md }}>
      <span className="hc-display" style={{ fontSize: TYPE.lead + 1 }}>{children}</span>
      {right}
    </div>
  );
}

export function ErrorLine({ children }) {
  if (!children) return null;
  return (
    <div role="alert" style={{ color: "var(--danger)", fontSize: TYPE.small, margin: `${SPACE.sm}px 0` }}>
      {children}
    </div>
  );
}

// Data odierna in formato yyyy-mm-dd (ora locale, non UTC).
export function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// true su schermi larghi (tablet in orizzontale, desktop): la dashboard
// passa da una colonna con navigazione in fondo a due colonne con barra
// laterale. Una sola navigazione resa alla volta, mai due copie.
export function useWide(minWidth = 1024) {
  const query = `(min-width: ${minWidth}px)`;
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setWide(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [query]);
  return wide;
}

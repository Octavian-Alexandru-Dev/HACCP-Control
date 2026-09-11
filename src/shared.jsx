// Design tokens and small pieces shared across every screen. Deliberately a
// single visual identity (unlike the digital menu's per-restaurant THEMES):
// this is an internal compliance tool, not a customer-facing brand, so it
// stays out of the way instead of asking for attention. Colors are exposed
// as CSS custom properties (see GlobalStyle) so dark mode is a media query,
// not a second copy of every value in JS.
import React, { useState, useEffect, useCallback, useRef } from "react";
import { ShieldCheck } from "lucide-react";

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

export const TYPE = {
  micro: 10, tiny: 11, small: 12.5, body: 14, bodyLg: 15,
  lead: 16, heading: 20, modalTitle: 22, display: 27,
};

export const SPACE = { xxs: 4, xs: 6, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 };

// Neutral color for the loading screen shown before GlobalStyle's CSS
// variables are guaranteed to be in the DOM.
export const FALLBACK_STYLE = { color: "#3A3A3A", fontFamily: FONT_STACK(), background: "#F6F7F5" };

function FONT_STACK() {
  return "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
}

export function GlobalStyle() {
  return (
    <style>{`
      :root {
        --bg: #F6F7F5;
        --bg-alt: #ECEFEC;
        --card: #FFFFFF;
        --ink: #1B1F1C;
        --ink-soft: #5B6660;
        --line: rgba(27,31,28,0.14);
        --primary: #1F3D33;
        --primary-ink: #F6F7F5;
        --accent: #2F7D5C;
        --danger: #B3261E;
        --danger-soft: #F6E4E2;
        --radius: 10px;
      }
      @media (prefers-color-scheme: dark) {
        :root {
          --bg: #141815;
          --bg-alt: #1C211D;
          --card: #1E2420;
          --ink: #EDEFEC;
          --ink-soft: #A9B3AC;
          --line: rgba(255,255,255,0.14);
          --primary: #6FBE99;
          --primary-ink: #12160F;
          --accent: #3FAE82;
          --danger: #E5726B;
          --danger-soft: #3A211F;
        }
      }
      * { box-sizing: border-box; }
      html { color-scheme: light dark; }
      .hc-root {
        background: var(--bg);
        color: var(--ink);
        font-family: ${FONT_STACK()};
        min-height: 100vh;
      }
      .hc-card { background: var(--card); border: 1px solid var(--line); border-radius: var(--radius); }
      .hc-hairline { border: none; border-top: 1px solid var(--line); }
      .hc-btn { transition: transform .12s ease, filter .12s ease, background .15s ease; touch-action: manipulation; }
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
        font-family: ${FONT_STACK()};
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
      <ShieldCheck size={size} color="var(--primary)" strokeWidth={2.2} />
      {withLabel && (
        <span style={{ fontSize: TYPE.lead, fontWeight: 700, letterSpacing: -0.2, color: "var(--ink)" }}>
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
export function toDate(value) {
  if (!value) return null;
  return typeof value.toDate === "function" ? value.toDate() : new Date(value);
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
export function Field({ label, children }) {
  return (
    <label style={{ display: "block", marginBottom: SPACE.lg }}>
      <span style={{ display: "block", fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)", marginBottom: 6 }}>
        {label}
      </span>
      {children}
    </label>
  );
}

const inputStyle = {
  width: "100%", padding: "9px 11px", border: "1px solid var(--line)", borderRadius: 6, fontSize: TYPE.body,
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
      padding: "10px 18px", background: "var(--primary)", color: "var(--primary-ink)",
      border: "none", borderRadius: 6, fontSize: TYPE.body, fontWeight: 600,
      cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 8, ...style,
    }}>
      {children}
    </button>
  );
}

export function SecondaryButton({ children, style, ...props }) {
  return (
    <button className="hc-btn" {...props} style={{
      padding: "9px 16px", background: "none", color: "var(--ink)",
      border: "1px solid var(--line)", borderRadius: 6, fontSize: TYPE.body,
      cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 8, ...style,
    }}>
      {children}
    </button>
  );
}

export function IconButton({ children, style, ...props }) {
  return (
    <button className="hc-btn" {...props} style={{
      padding: 8, background: "none", color: "var(--ink-soft)",
      border: "1px solid var(--line)", borderRadius: 6, cursor: "pointer",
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

export function TopBar({ title, onBack, right }) {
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
        <span style={{ fontSize: TYPE.lead, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {title}
        </span>
      </div>
      {right && <div style={{ display: "flex", alignItems: "center", gap: SPACE.sm, flexShrink: 0 }}>{right}</div>}
    </div>
  );
}

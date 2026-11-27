// Navigazione principale: barra laterale fissa su schermi larghi (sempre
// visibile su ogni schermata, con "Home" in cima e la voce attiva
// evidenziata), elenco completo in Home su telefono.
//
// Personalizzabile da ogni utente ("Personalizza menù"): ordine delle voci
// dentro ogni gruppo e voci nascoste, salvati nel suo staff/{uid}.navPrefs.
// Le preferenze di uno non cambiano la barra degli altri; "Ripristina" torna
// all'ordine predefinito. Una voce nascosta resta raggiungibile da Home
// (calendario, avvisi) e via URL: si toglie solo dalla barra.
import React, { useState } from "react";
import { ChevronRight, ChevronUp, ChevronDown, Eye, EyeOff, LogOut, SlidersHorizontal, Check, RotateCcw, Home } from "lucide-react";
import { Logo, TYPE, SPACE } from "./shared";
import CompanyLogo from "./CompanyLogo.jsx";
import { staffLogout } from "./staff-shared";
import { updateNavPrefs } from "./staffProfile";

export const HOME_ITEM = { key: "home", label: "Home", icon: Home, area: null };

// Applica ordine e visibilità personali ai gruppi predefiniti. Le voci
// nuove (non ancora nelle preferenze) finiscono in fondo al loro gruppo.
export function applyNavPrefs(groups, prefs, { includeHidden = false } = {}) {
  const hidden = new Set(prefs?.hidden || []);
  return groups.map((g) => {
    const order = prefs?.order?.[g.id] || [];
    const pos = (key) => { const i = order.indexOf(key); return i === -1 ? Number.MAX_SAFE_INTEGER : i; };
    const items = [...g.items]
      .map((item, i) => ({ item, i }))
      .sort((a, b) => pos(a.item.key) - pos(b.item.key) || a.i - b.i)
      .map(({ item }) => ({ ...item, hidden: hidden.has(item.key) }))
      .filter((item) => includeHidden || !item.hidden);
    return { ...g, items };
  });
}

function NavButton({ opt, active, onChoose, compact }) {
  return (
    <button
      type="button"
      onClick={() => onChoose(opt)}
      className="hc-row hc-btn"
      aria-current={active ? "page" : undefined}
      style={{
        width: "100%", display: "flex", alignItems: "center", gap: SPACE.md, minHeight: compact ? 44 : 48, padding: "0 10px",
        border: "none", borderRadius: 10, cursor: "pointer", textAlign: "left", fontSize: TYPE.body,
        background: active ? "var(--bg-alt)" : "none", color: "var(--ink)", fontWeight: active ? 700 : 400,
        boxShadow: active ? "inset 3px 0 0 var(--accent)" : "none",
      }}
    >
      <opt.icon size={18} color={active ? "var(--accent)" : "var(--ink-soft)"} style={{ flexShrink: 0 }} />
      <span style={{ flex: 1 }}>{opt.label}</span>
      {!compact && <ChevronRight size={15} color="var(--ink-soft)" />}
    </button>
  );
}

const smallBtn = {
  width: 40, height: 40, display: "inline-flex", alignItems: "center", justifyContent: "center",
  border: "1px solid var(--line)", borderRadius: 8, background: "var(--card)", color: "var(--ink)", cursor: "pointer",
};

function EditRow({ opt, first, last, onMove, onToggle }) {
  return (
    <div className="hc-row" data-testid="nav-edit-row" style={{ display: "flex", alignItems: "center", gap: 6, minHeight: 48, padding: "0 6px", borderRadius: 10, opacity: opt.hidden ? 0.5 : 1 }}>
      <opt.icon size={17} color="var(--ink-soft)" style={{ flexShrink: 0 }} />
      <span style={{ flex: 1, fontSize: TYPE.small, minWidth: 0 }}>{opt.label}</span>
      <button type="button" className="hc-btn" style={smallBtn} disabled={first} onClick={() => onMove(-1)} aria-label={`Sposta su ${opt.label}`}><ChevronUp size={15} /></button>
      <button type="button" className="hc-btn" style={smallBtn} disabled={last} onClick={() => onMove(1)} aria-label={`Sposta giù ${opt.label}`}><ChevronDown size={15} /></button>
      <button type="button" className="hc-btn" style={smallBtn} onClick={onToggle} aria-label={`${opt.hidden ? "Mostra" : "Nascondi"} ${opt.label}`} aria-pressed={!opt.hidden}>
        {opt.hidden ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
  );
}

function GroupLabel({ children }) {
  return (
    <div style={{ fontSize: TYPE.tiny, letterSpacing: 0.8, textTransform: "uppercase", color: "var(--ink-soft)", fontWeight: 600, padding: "0 10px", marginBottom: 4 }}>
      {children}
    </div>
  );
}

/**
 * groups: gruppi predefiniti (App.jsx). activeKey: voce corrente.
 * session: per leggere/salvare le preferenze dell'utente.
 */
export function NavList({ groups, activeKey, onChoose, session, compact = false, showHome = true, onEditingChange }) {
  const [editing, setEditingState] = useState(false);
  const setEditing = (v) => { setEditingState(v); onEditingChange?.(v); };
  const prefs = session?.navPrefs || null;
  const shown = applyNavPrefs(groups, prefs, { includeHidden: editing });

  const save = (next) => updateNavPrefs(session.user.uid, next).catch((err) => console.error("[menu] Salvataggio preferenze non riuscito:", err));

  const move = (groupId, key, delta) => {
    const keys = applyNavPrefs(groups, prefs, { includeHidden: true }).find((g) => g.id === groupId).items.map((i) => i.key);
    const i = keys.indexOf(key);
    const j = i + delta;
    if (j < 0 || j >= keys.length) return;
    [keys[i], keys[j]] = [keys[j], keys[i]];
    save({ order: { ...(prefs?.order || {}), [groupId]: keys }, hidden: prefs?.hidden || [] });
  };
  const toggle = (key) => {
    const hidden = new Set(prefs?.hidden || []);
    if (hidden.has(key)) hidden.delete(key); else hidden.add(key);
    save({ order: prefs?.order || {}, hidden: [...hidden] });
  };

  return (
    <nav aria-label="Sezioni">
      {showHome && !editing && (
        <div style={{ marginBottom: SPACE.md }}>
          <NavButton opt={HOME_ITEM} active={activeKey === "home"} onChoose={onChoose} compact={compact} />
        </div>
      )}
      {shown.map((g) => g.items.length > 0 && (
        <div key={g.id} style={{ marginBottom: SPACE.lg }} role="group" aria-label={g.label}>
          <GroupLabel>{g.label}</GroupLabel>
          {g.items.map((opt, i) => (editing ? (
            <EditRow key={opt.key} opt={opt} first={i === 0} last={i === g.items.length - 1}
              onMove={(d) => move(g.id, opt.key, d)} onToggle={() => toggle(opt.key)} />
          ) : (
            <NavButton key={opt.key} opt={opt} active={activeKey === opt.key} onChoose={onChoose} compact={compact} />
          )))}
        </div>
      ))}
      {session && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", padding: "0 4px" }}>
          {editing ? (
            <>
              <button type="button" className="hc-btn" onClick={() => setEditing(false)} style={{ ...smallBtn, width: "auto", padding: "0 12px", gap: 6, fontWeight: 600, fontSize: TYPE.small, background: "var(--primary)", color: "var(--primary-ink)", border: "none" }}>
                <Check size={15} /> Fine
              </button>
              <button type="button" className="hc-btn" onClick={() => save(null)} style={{ ...smallBtn, width: "auto", padding: "0 12px", gap: 6, fontSize: TYPE.small }}>
                <RotateCcw size={14} /> Ripristina
              </button>
            </>
          ) : (
            <button type="button" className="hc-btn" onClick={() => setEditing(true)} style={{ ...smallBtn, width: "auto", padding: "0 12px", gap: 6, fontSize: TYPE.small, color: "var(--ink-soft)" }}>
              <SlidersHorizontal size={14} /> Personalizza menù
            </button>
          )}
        </div>
      )}
    </nav>
  );
}

// Struttura fissa su schermi larghi: barra laterale + contenuto. Su
// telefono il contenuto occupa tutto lo schermo (navigazione in Home).
export function AppLayout({ wide, groups, activeKey, onChoose, session, children }) {
  // In modifica la barra si allarga: nome della voce e tre comandi da 40px.
  const [editing, setEditing] = useState(false);
  if (!wide) return children;
  return (
    <div className="hc-root" style={{ display: "grid", gridTemplateColumns: `${editing ? 360 : 264}px minmax(0, 1fr)`, minHeight: "100vh", background: "var(--bg)" }}>
      <aside className="hc-no-print" style={{ borderRight: "1px solid var(--line)", background: "var(--card)", padding: `${SPACE.xl}px ${SPACE.md}px`, position: "sticky", top: 0, height: "100vh", overflowY: "auto", display: "flex", flexDirection: "column", gap: SPACE.lg }}>
        <div style={{ padding: "0 10px", display: "flex", flexDirection: "column", gap: SPACE.md }}>
          <CompanyLogo height={64} />
          <Logo size={20} />
        </div>
        <div style={{ flex: 1 }}>
          <NavList groups={groups} activeKey={activeKey} onChoose={onChoose} session={session} compact onEditingChange={setEditing} />
        </div>
        <button onClick={staffLogout} className="hc-btn" style={{ minHeight: 44, background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer", fontSize: TYPE.small, display: "flex", alignItems: "center", gap: 6, padding: "0 10px" }}>
          <LogOut size={14} /> Esci
        </button>
      </aside>
      <div style={{ minWidth: 0 }}>{children}</div>
    </div>
  );
}

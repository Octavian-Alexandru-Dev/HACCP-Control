// Navigazione principale: barra laterale fissa su schermi larghi (sempre
// visibile su ogni schermata, con "Home" in cima e la voce attiva
// evidenziata), elenco completo in Home su telefono.
//
// Personalizzabile da ogni utente in Impostazioni (NavPrefsEditor,
// Settings.jsx): ordine delle voci dentro ogni gruppo e voci nascoste,
// salvati nel suo haccpStaff/{uid}.navPrefs. Le preferenze di uno non cambiano
// la barra degli altri; "Ripristina" torna all'ordine predefinito. Una voce
// nascosta resta raggiungibile da Home (calendario, avvisi) e via URL: si
// toglie solo dalla barra. Le voci `pinned` (Impostazioni) non si possono
// nascondere, altrimenti non ci sarebbe più modo di farle ricomparire.
import React from "react";
import { ChevronRight, ChevronUp, ChevronDown, Eye, EyeOff, LogOut, RotateCcw, Home, Lock, UtensilsCrossed } from "lucide-react";
import { ShellContext, MENU_STAFF_URL, ROLE_LABELS, BOTTOM_NAV_HEIGHT } from "../ui/shell";
import { Logo, TYPE, SPACE } from "../ui/shared";
import CompanyLogo from "../ui/CompanyLogo.jsx";
import { staffLogout } from "../staff/staff-shared";
import { updateNavPrefs } from "../staff/staffProfile";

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
      .map(({ item }) => ({ ...item, hidden: !item.pinned && hidden.has(item.key) }))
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
      {opt.pinned ? (
        <span style={{ ...smallBtn, border: "none", background: "none", color: "var(--ink-soft)", cursor: "default" }} title="Sempre visibile">
          <Lock size={14} aria-label={`${opt.label} sempre visibile`} />
        </span>
      ) : (
        <button type="button" className="hc-btn" style={smallBtn} onClick={onToggle} aria-label={`${opt.hidden ? "Mostra" : "Nascondi"} ${opt.label}`} aria-pressed={!opt.hidden}>
          {opt.hidden ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      )}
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
 * session: per leggere le preferenze dell'utente (ordine, voci nascoste).
 */
export function NavList({ groups, activeKey, onChoose, session, compact = false, showHome = true }) {
  const shown = applyNavPrefs(groups, session?.navPrefs || null);
  return (
    <nav aria-label="Sezioni">
      {showHome && (
        <div style={{ marginBottom: SPACE.md }}>
          <NavButton opt={HOME_ITEM} active={activeKey === "home"} onChoose={onChoose} compact={compact} />
        </div>
      )}
      {shown.map((g) => g.items.length > 0 && (
        <div key={g.id} style={{ marginBottom: SPACE.lg }} role="group" aria-label={g.label}>
          <GroupLabel>{g.label}</GroupLabel>
          {g.items.map((opt) => (
            <NavButton key={opt.key} opt={opt} active={activeKey === opt.key} onChoose={onChoose} compact={compact} />
          ))}
        </div>
      ))}
    </nav>
  );
}

// Impostazioni → "Menu laterale": sposta su/giù dentro il gruppo, nascondi
// o mostra, ripristina. Ogni tocco si salva subito sull'utente; la barra
// laterale (stessa sessione) si aggiorna da sola.
export function NavPrefsEditor({ groups, session }) {
  const prefs = session?.navPrefs || null;
  const all = applyNavPrefs(groups, prefs, { includeHidden: true });
  const save = (next) => updateNavPrefs(session.user.uid, next).catch((err) => console.error("[menu] Salvataggio preferenze non riuscito:", err));

  const move = (groupId, key, delta) => {
    const keys = all.find((g) => g.id === groupId).items.map((i) => i.key);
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
    <div data-testid="nav-editor">
      {all.map((g) => g.items.length > 0 && (
        <div key={g.id} style={{ marginBottom: SPACE.lg }} role="group" aria-label={`Modifica ${g.label}`}>
          <GroupLabel>{g.label}</GroupLabel>
          {g.items.map((opt, i) => (
            <EditRow key={opt.key} opt={opt} first={i === 0} last={i === g.items.length - 1}
              onMove={(d) => move(g.id, opt.key, d)} onToggle={() => toggle(opt.key)} />
          ))}
        </div>
      ))}
      <button type="button" className="hc-btn" onClick={() => save(null)} disabled={!prefs}
        style={{ ...smallBtn, width: "auto", padding: "0 12px", gap: 6, fontSize: TYPE.small }}>
        <RotateCcw size={14} /> Ripristina ordine predefinito
      </button>
    </div>
  );
}

// Sezioni della barra in basso su telefono (come i Tavoli/Prenotazioni del
// menù): Home più le aree d'uso quotidiano, se l'account le vede. Tutto il
// resto è in Home ("Tutte le sezioni").
const BOTTOM_KEYS = ["temperature", "pulizie", "lotti", "profilo"];

function BottomNav({ groups, activeKey, onChoose }) {
  const all = groups.flatMap((g) => g.items);
  const sections = [HOME_ITEM, ...BOTTOM_KEYS.map((k) => all.find((i) => i.key === k)).filter(Boolean)];
  const SHORT = { temperature: "Temperature", pulizie: "Pulizie", lotti: "Lotti", profilo: "Profilo", home: "Home" };
  return (
    <nav aria-label="Barra in basso" className="hc-no-print" style={{
      position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 30, background: "var(--card)", borderTop: "1px solid var(--line)",
      paddingBottom: "env(safe-area-inset-bottom)",
    }}>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${sections.length}, 1fr)`, height: BOTTOM_NAV_HEIGHT, maxWidth: 640, margin: "0 auto" }}>
        {sections.map((s) => {
          const active = s.key === activeKey;
          return (
            <button key={s.key} type="button" onClick={() => onChoose(s)} aria-current={active ? "page" : undefined} className="hc-btn" style={{
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 3,
              minWidth: 0, border: "none", background: "none", cursor: "pointer", padding: "6px 0",
              color: active ? "var(--ink)" : "var(--ink-soft)", WebkitTapHighlightColor: "transparent",
            }}>
              <span style={{
                width: 60, height: 32, borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center",
                background: active ? "color-mix(in srgb, var(--accent) 14%, transparent)" : "transparent", transition: "background .15s",
              }}>
                <s.icon size={22} strokeWidth={active ? 2.4 : 2} color={active ? "var(--accent)" : "var(--ink-soft)"} />
              </span>
              <span style={{ fontSize: 12, fontWeight: active ? 700 : 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}>
                {SHORT[s.key] || s.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

// Telefono: stesso schema dell'area staff del menù (barra in alto con
// "Sala" ed "Esci", sezioni in basso). La barra in alto la disegna TopBar
// (shared.jsx) leggendo ShellContext.
function PhoneShell({ groups, activeKey, onChoose, session, children }) {
  const shell = { phone: true, name: session?.name || "", roleLabel: ROLE_LABELS[session?.role] || "", onLogout: staffLogout };
  return (
    <ShellContext.Provider value={shell}>
      <div style={{ paddingBottom: `calc(${BOTTOM_NAV_HEIGHT}px + env(safe-area-inset-bottom))` }}>{children}</div>
      <BottomNav groups={groups} activeKey={activeKey} onChoose={onChoose} />
    </ShellContext.Provider>
  );
}

// Struttura fissa su schermi larghi: barra laterale + contenuto. Su
// telefono: PhoneShell (barre in alto e in basso, come il menù).
export function AppLayout({ wide, groups, activeKey, onChoose, session, children }) {
  if (!wide) return <PhoneShell groups={groups} activeKey={activeKey} onChoose={onChoose} session={session}>{children}</PhoneShell>;
  return (
    <div className="hc-root" style={{ display: "grid", gridTemplateColumns: "264px minmax(0, 1fr)", minHeight: "100vh", background: "var(--bg)" }}>
      <aside className="hc-no-print" style={{ borderRight: "1px solid var(--line)", background: "var(--card)", padding: `${SPACE.xl}px ${SPACE.md}px`, position: "sticky", top: 0, height: "100vh", overflowY: "auto", display: "flex", flexDirection: "column", gap: SPACE.lg }}>
        <div style={{ padding: "0 10px", display: "flex", flexDirection: "column", gap: SPACE.md }}>
          <CompanyLogo height={64} />
          <Logo size={20} />
        </div>
        <div style={{ flex: 1 }}>
          <NavList groups={groups} activeKey={activeKey} onChoose={onChoose} session={session} compact />
        </div>
        {/* Torna all'area staff del menù (stessi account), nella stessa scheda. */}
        <a href={MENU_STAFF_URL} className="hc-btn" style={{ minHeight: 48, display: "flex", alignItems: "center", gap: SPACE.md, padding: "0 10px", borderRadius: 10, border: "1px solid var(--line)", color: "var(--ink)", textDecoration: "none", fontSize: TYPE.body, fontWeight: 500 }}>
          <UtensilsCrossed size={18} color="var(--accent)" /> Vai alla sala (menù)
        </a>
        <button onClick={staffLogout} className="hc-btn" style={{ minHeight: 44, background: "none", border: "none", color: "var(--ink-soft)", cursor: "pointer", fontSize: TYPE.small, display: "flex", alignItems: "center", gap: 6, padding: "0 10px" }}>
          <LogOut size={14} /> Esci
        </button>
      </aside>
      <div style={{ minWidth: 0 }}>{children}</div>
    </div>
  );
}

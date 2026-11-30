// Login, session state and role gating — same shape as the digital menu's
// staff-shared.jsx: Firebase Auth for identity, a haccpStaff/{uid} Firestore
// document for role (admin/operatore). Accounts are created by hand by
// whoever administers the tool, never via public self-signup, so any
// authenticated user is trusted staff (see firestore.rules).
import React, { useState, useEffect } from "react";
import { Lock, AlertCircle, LogOut } from "lucide-react";
import { onSnapshot } from "firebase/firestore";
import { staffDocRef } from "./staffProfile";
import { auth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "../firebase/firebase-auth";
import { loginEmail } from "./staffUsername";
import { Logo, TYPE, SPACE } from "../ui/shared";
import CompanyLogo from "../ui/CompanyLogo.jsx";

// - "loading": don't know yet whether the user is authenticated / don't know their role yet
// - "signed-out": no authenticated user
// - "no-role": authenticated, but no haccpStaff/{uid} document with a valid role
// - "ready": authenticated and with an assigned role
export function useStaffSession() {
  const [fbUser, setFbUser] = useState(undefined);
  const [staffDoc, setStaffDoc] = useState(undefined);

  useEffect(() => onAuthStateChanged(auth, (u) => setFbUser(u || null)), []);

  useEffect(() => {
    if (!fbUser) {
      setStaffDoc(undefined);
      return;
    }
    return onSnapshot(staffDocRef(fbUser.uid), (snap) => {
      setStaffDoc(snap.exists() ? snap.data() : null);
    });
  }, [fbUser]);

  if (fbUser === undefined) return { status: "loading" };
  if (fbUser === null) return { status: "signed-out" };
  if (staffDoc === undefined) return { status: "loading" };
  if (!staffDoc || !staffDoc.role) return { status: "no-role", user: fbUser };
  return {
    status: "ready",
    user: fbUser,
    role: staffDoc.role,
    name: staffDoc.name || fbUser.email,
    signatureUrl: staffDoc.signatureUrl || null,
    // Preferenze personali della barra laterale (Navigation.jsx).
    navPrefs: staffDoc.navPrefs || null,
    // Tema e chiaro/scuro personali (themes.js, Settings.jsx).
    appearance: staffDoc.appearance || null,
    demoMode: staffDoc.demoMode === true,
    // Avvisi della Home rimandati o spenti (staffProfile.js → saveHint).
    hints: staffDoc.hints || {},
  };
}

export function StaffLoginScreen() {
  // Dal menù (pulsante "HACCP") arriva il nome utente in ?utente=: già
  // scritto, si mette solo la password.
  const [fromMenu] = useState(() => {
    try { return new URLSearchParams(window.location.search).get("utente") || ""; } catch { return ""; }
  });
  const [email, setEmail] = useState(fromMenu);
  const [pass, setPass] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, loginEmail(email), pass);
    } catch (err) {
      const code = err && err.code;
      if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
        setError("Nome utente o password non corretti.");
      } else if (code === "auth/invalid-email") {
        setError("Nome utente non valido.");
      } else if (code === "auth/too-many-requests") {
        setError("Troppi tentativi. Riprova tra qualche minuto.");
      } else {
        setError("Accesso non riuscito. Riprova.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="hc-root" style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <form onSubmit={submit} className="hc-card" style={{ padding: "36px 30px", width: "100%", maxWidth: 340 }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, marginBottom: 22 }}>
          <CompanyLogo height={72} live={false} />
          <Logo size={26} />
        </div>

        {/* Stessi account del menù: nome utente (o email) e password. */}
        <label htmlFor="login-user" style={{ fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)" }}>Nome utente o email</label>
        <input
          id="login-user" type="text" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus={!fromMenu}
          autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username"
          style={{ width: "100%", padding: "10px 12px", marginTop: 6, marginBottom: 16, border: "1px solid var(--line)", borderRadius: 6, fontSize: TYPE.bodyLg }}
        />
        <label htmlFor="login-pass" style={{ fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)" }}>Password</label>
        <input
          id="login-pass" autoComplete="current-password" autoFocus={Boolean(fromMenu)} type="password" value={pass} onChange={(e) => setPass(e.target.value)}
          style={{ width: "100%", padding: "10px 12px", marginTop: 6, marginBottom: 8, border: "1px solid var(--line)", borderRadius: 6, fontSize: TYPE.bodyLg }}
        />

        {error && (
          <div style={{ display: "flex", gap: SPACE.xs, alignItems: "center", color: "var(--danger)", fontSize: TYPE.small, marginTop: 8 }}>
            <AlertCircle size={14} /> {error}
          </div>
        )}

        <button type="submit" disabled={busy} className="hc-btn" style={{
          width: "100%", marginTop: 18, padding: "11px 0", background: "var(--primary)", color: "var(--primary-ink)",
          border: "none", borderRadius: 6, fontSize: TYPE.body, fontWeight: 600, letterSpacing: 0.3,
          cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
        }}>
          <Lock size={14} /> {busy ? "Accesso…" : "Accedi"}
        </button>
      </form>
    </div>
  );
}

export function StaffMessageScreen({ title, message, onLogout }) {
  return (
    <div className="hc-root" style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div className="hc-card" style={{ padding: "32px 28px", width: "100%", maxWidth: 380, textAlign: "center" }}>
        <AlertCircle size={28} color="var(--danger)" style={{ marginBottom: 12 }} />
        <div style={{ fontSize: TYPE.heading, fontWeight: 700, color: "var(--ink)", marginBottom: 10 }}>{title}</div>
        <div style={{ fontSize: TYPE.body, color: "var(--ink-soft)", marginBottom: 20, lineHeight: 1.5 }}>{message}</div>
        <button onClick={onLogout} className="hc-btn" style={{
          margin: "0 auto", padding: "9px 18px", background: "none", border: "1px solid var(--line)",
          borderRadius: 6, color: "var(--ink)", fontSize: TYPE.small, cursor: "pointer",
          display: "flex", alignItems: "center", gap: 6,
        }}>
          <LogOut size={13} /> Esci
        </button>
      </div>
    </div>
  );
}

export function StaffLoadingScreen() {
  return (
    <div className="hc-root" style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      Caricamento…
    </div>
  );
}

export function staffLogout() {
  return signOut(auth);
}

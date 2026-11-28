// Anagrafica → Logo del locale (admin): carica il logo che compare
// nell'app e nell'intestazione dei report PDF. Salvato in Firestore come
// PNG già ridotto (imageTools.processLogo), niente servizi esterni.
import React, { useRef, useState } from "react";
import { Upload, RotateCcw, Check, AlertCircle } from "lucide-react";
import { SecondaryButton, TYPE, SPACE } from "../../ui/shared";
import { useStaffSession } from "../../staff/staff-shared";
import { useLogo, saveLogo, resetLogo, DEFAULT_LOGO } from "../../ui/branding";
import { loadImage, processLogo } from "../../ui/imageTools";

export default function LogoPanel() {
  const session = useStaffSession();
  const logo = useLogo(true);
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const run = async (fn, ok) => {
    setBusy(true);
    setMsg(null);
    try { await fn(); setMsg({ ok: true, text: ok }); } catch (e) { setMsg({ ok: false, text: e.message || "Operazione non riuscita." }); } finally { setBusy(false); }
  };
  const onFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) run(async () => saveLogo(processLogo(await loadImage(file)), { userName: session.name }), "Logo salvato");
  };

  return (
    <section className="hc-card" aria-label="Logo del locale" style={{ padding: SPACE.lg }}>
      <span className="hc-display" style={{ fontSize: TYPE.lead + 1 }}>Logo del locale</span>
      <p style={{ fontSize: TYPE.small, color: "var(--ink-soft)", margin: "4px 0 12px" }}>
        Compare nella barra laterale, nella schermata di accesso e nell'intestazione dei report PDF. Viene salvato senza
        perdita di qualità (PNG, al massimo 600×240).
      </p>
      <div style={{ border: "1px solid var(--line)", borderRadius: 8, padding: SPACE.md, background: "#fff", marginBottom: SPACE.md }}>
        <img src={logo} alt="Logo attuale" data-testid="logo-preview" style={{ maxHeight: 80, maxWidth: "100%", objectFit: "contain", display: "block" }} />
      </div>
      <input ref={input} type="file" accept="image/*" aria-label="File del logo" onChange={onFile} style={{ display: "none" }} />
      <div style={{ display: "flex", gap: SPACE.sm, flexWrap: "wrap" }}>
        <SecondaryButton onClick={() => input.current?.click()} disabled={busy}><Upload size={15} /> Carica logo</SecondaryButton>
        {logo !== DEFAULT_LOGO && (
          <SecondaryButton disabled={busy} onClick={() => run(() => resetLogo({ userName: session.name }), "Ripristinato il logo predefinito")}>
            <RotateCcw size={15} /> Logo predefinito
          </SecondaryButton>
        )}
      </div>
      {msg && (
        <div role={msg.ok ? "status" : "alert"} style={{ display: "flex", gap: 6, alignItems: "center", marginTop: SPACE.sm, fontSize: TYPE.small, color: msg.ok ? "var(--ok)" : "var(--danger)" }}>
          {msg.ok ? <Check size={14} /> : <AlertCircle size={14} />} {msg.text}
        </div>
      )}
    </section>
  );
}

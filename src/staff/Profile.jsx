// Profilo personale: la firma usata per timbrare i report PDF (Report.jsx)
// e le schede (firma del responsabile, del rilevatore). La firma viene
// applicata solo alle voci che la persona ha effettivamente compilato da
// autenticata — è una comodità di firma, non un modo per far apparire
// compilate voci che non lo sono: autore, data e ora restano sempre quelli
// reali dell'inserimento.
//
// La firma si salva direttamente nel database (haccpStaff/{uid}.signatureUrl,
// PNG in data URL): da una foto o disegnata con il dito sullo schermo,
// ripulita e ridotta da imageTools.js a un riquadro allungato 600×200.
import React, { useState, useRef, useEffect } from "react";
import { PenLine, Upload, AlertCircle, Eraser, Save, Check } from "lucide-react";
import { TopBar, SecondaryButton, PrimaryButton, TYPE, SPACE } from "../ui/shared";
import { useStaffSession } from "./staff-shared";
import { updateOwnSignature } from "./staffProfile";
import { loadImage, processSignature, SIGNATURE_SIZE } from "../ui/imageTools";

function SignaturePad({ onSave, onCancel, busy }) {
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const ctx = canvasRef.current.getContext("2d");
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#1A1A1A";
  }, []);

  const point = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * SIGNATURE_SIZE.width, ((e.clientY - r.top) / r.height) * SIGNATURE_SIZE.height];
  };
  const down = (e) => {
    e.preventDefault();
    canvasRef.current.setPointerCapture?.(e.pointerId);
    drawing.current = true;
    const ctx = canvasRef.current.getContext("2d");
    ctx.beginPath();
    ctx.moveTo(...point(e));
    ctx.lineTo(...point(e));
    ctx.stroke();
    setEmpty(false);
  };
  const move = (e) => {
    if (!drawing.current) return;
    const ctx = canvasRef.current.getContext("2d");
    ctx.lineTo(...point(e));
    ctx.stroke();
  };
  const up = () => { drawing.current = false; };
  const clear = () => {
    canvasRef.current.getContext("2d").clearRect(0, 0, SIGNATURE_SIZE.width, SIGNATURE_SIZE.height);
    setEmpty(true);
  };

  return (
    <div style={{ marginBottom: SPACE.md }}>
      <canvas
        ref={canvasRef}
        width={SIGNATURE_SIZE.width}
        height={SIGNATURE_SIZE.height}
        aria-label="Riquadro per firmare"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
        style={{ width: "100%", aspectRatio: "3 / 1", border: "1px dashed var(--line)", borderRadius: 8, background: "#fff", touchAction: "none", display: "block" }}
      />
      <div style={{ fontSize: TYPE.tiny, color: "var(--ink-soft)", margin: "6px 0 10px" }}>Firma con il dito o con il mouse dentro il riquadro.</div>
      <div style={{ display: "flex", gap: SPACE.sm, flexWrap: "wrap" }}>
        <PrimaryButton onClick={() => onSave(canvasRef.current)} disabled={empty || busy}><Save size={15} /> Salva firma</PrimaryButton>
        <SecondaryButton onClick={clear} disabled={empty}><Eraser size={15} /> Cancella</SecondaryButton>
        <SecondaryButton onClick={onCancel}>Annulla</SecondaryButton>
      </div>
    </div>
  );
}

export default function Profile({ onBack }) {
  const session = useStaffSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [drawingMode, setDrawingMode] = useState(false);
  const fileInputRef = useRef(null);

  if (session.status !== "ready") return null;

  const store = async (getDataUrl) => {
    setError("");
    setSaved(false);
    setBusy(true);
    try {
      const dataUrl = await getDataUrl();
      await updateOwnSignature(session.user.uid, dataUrl);
      setSaved(true);
      setDrawingMode(false);
    } catch (err) {
      setError(err.message || "Salvataggio non riuscito.");
    } finally {
      setBusy(false);
    }
  };

  const onFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) store(async () => processSignature(await loadImage(file)));
  };

  return (
    <div className="hc-root">
      <TopBar title="Profilo" onBack={onBack} />
      <div style={{ maxWidth: 520, margin: "0 auto", padding: SPACE.lg }}>
        <div className="hc-card" style={{ padding: SPACE.lg }}>
          <div style={{ fontSize: TYPE.lead, fontWeight: 700 }}>{session.name}</div>
          <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginBottom: SPACE.lg }}>
            {session.role === "admin" ? "Amministratore" : "Operatore"}
          </div>

          <div style={{ fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)", marginBottom: 8 }}>
            Firma per report e schede
          </div>

          {drawingMode ? (
            <SignaturePad busy={busy} onCancel={() => setDrawingMode(false)} onSave={(canvas) => store(async () => processSignature(canvas))} />
          ) : (
            <>
              {session.signatureUrl ? (
                <div style={{ border: "1px solid var(--line)", borderRadius: 8, padding: SPACE.md, marginBottom: SPACE.md, background: "#fff" }}>
                  <img src={session.signatureUrl} alt="Firma" data-testid="signature-preview" style={{ width: "100%", maxWidth: 300, aspectRatio: "3 / 1", objectFit: "contain", display: "block" }} />
                </div>
              ) : (
                <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--ink-soft)", fontSize: TYPE.small, marginBottom: SPACE.md }}>
                  <PenLine size={16} /> Nessuna firma salvata ancora.
                </div>
              )}
              <input ref={fileInputRef} type="file" accept="image/*" aria-label="Foto della firma" onChange={onFileChange} disabled={busy} style={{ display: "none" }} />
              <div style={{ display: "flex", gap: SPACE.sm, flexWrap: "wrap" }}>
                <SecondaryButton onClick={() => { setSaved(false); setDrawingMode(true); }} disabled={busy}><PenLine size={15} /> Firma sullo schermo</SecondaryButton>
                <SecondaryButton onClick={() => fileInputRef.current?.click()} disabled={busy}>
                  <Upload size={15} /> {busy ? "Salvataggio…" : "Carica una foto"}
                </SecondaryButton>
              </div>
            </>
          )}

          {saved && (
            <div role="status" style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--ok)", fontSize: TYPE.small, marginTop: SPACE.sm, fontWeight: 600 }}>
              <Check size={14} /> Firma salvata
            </div>
          )}
          {error && (
            <div role="alert" style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--danger)", fontSize: TYPE.small, marginTop: SPACE.sm }}>
              <AlertCircle size={14} /> {error}
            </div>
          )}

          <div style={{ fontSize: TYPE.tiny, color: "var(--ink-soft)", marginTop: SPACE.md, lineHeight: 1.5 }}>
            La foto può essere scattata su un foglio bianco: margini e sfondo vengono tolti da soli e la firma è salvata
            senza perdita di qualità (PNG, 600×200). Viene usata solo per firmare le voci che compili tu: non compila nulla al
            posto tuo.
          </div>
        </div>
      </div>
    </div>
  );
}

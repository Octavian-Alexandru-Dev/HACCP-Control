// Profilo personale: carica la firma usata per timbrare i report PDF
// (Report.jsx). La firma viene applicata solo alle voci che l'operatore ha
// effettivamente compilato da autenticato — è una comodità di firma, non un
// modo per far apparire compilate voci che non lo sono: autore, data e ora
// restano sempre quelli reali dell'inserimento (vedi recordTemperatureLog /
// recordCleaningCompletion).
import React, { useState, useRef } from "react";
import { PenLine, Upload, AlertCircle } from "lucide-react";
import { TopBar, SecondaryButton, TYPE, SPACE } from "./shared";
import { useStaffSession } from "./staff-shared";
import { uploadSignatureImage } from "./cloudinary";
import { updateOwnSignature } from "./staffProfile";

export default function Profile({ onBack }) {
  const session = useStaffSession();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef(null);

  if (session.status !== "ready") return null;

  const onFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    setUploading(true);
    try {
      const url = await uploadSignatureImage(file);
      await updateOwnSignature(session.user.uid, url);
    } catch (err) {
      setError(err.message || "Caricamento non riuscito.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="hc-root">
      <TopBar title="Profilo" onBack={onBack} />
      <div style={{ maxWidth: 480, margin: "0 auto", padding: SPACE.lg }}>
        <div className="hc-card" style={{ padding: SPACE.lg }}>
          <div style={{ fontSize: TYPE.lead, fontWeight: 700 }}>{session.name}</div>
          <div style={{ fontSize: TYPE.small, color: "var(--ink-soft)", marginBottom: SPACE.lg }}>
            {session.role === "admin" ? "Amministratore" : "Operatore"}
          </div>

          <div style={{ fontSize: TYPE.tiny, letterSpacing: 0.6, textTransform: "uppercase", color: "var(--ink-soft)", marginBottom: 8 }}>
            Firma per i report PDF
          </div>

          {session.signatureUrl ? (
            <div className="hc-hairline" style={{ border: "1px solid var(--line)", borderRadius: 8, padding: SPACE.md, marginBottom: SPACE.md, background: "#fff" }}>
              <img src={session.signatureUrl} alt="Firma" style={{ maxHeight: 60, maxWidth: "100%", display: "block" }} />
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--ink-soft)", fontSize: TYPE.small, marginBottom: SPACE.md }}>
              <PenLine size={16} /> Nessuna firma caricata ancora.
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={onFileChange}
            disabled={uploading}
            style={{ display: "none" }}
          />
          <SecondaryButton onClick={() => fileInputRef.current?.click()} disabled={uploading}>
            <Upload size={15} /> {uploading ? "Caricamento…" : session.signatureUrl ? "Sostituisci firma" : "Carica firma"}
          </SecondaryButton>

          {error && (
            <div style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--danger)", fontSize: TYPE.small, marginTop: SPACE.sm }}>
              <AlertCircle size={14} /> {error}
            </div>
          )}

          <div style={{ fontSize: TYPE.tiny, color: "var(--ink-soft)", marginTop: SPACE.md, lineHeight: 1.5 }}>
            Immagine PNG con sfondo trasparente consigliata. Viene usata solo per timbrare i report delle voci
            che compili tu da autenticato: non compila nulla al posto tuo.
          </div>
        </div>
      </div>
    </div>
  );
}

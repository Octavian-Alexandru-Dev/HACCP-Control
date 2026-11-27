// Logo del locale (vedi branding.js). `live`: legge quello salvato in
// Firestore (solo da autenticati); altrimenti l'ultimo visto su questo
// dispositivo o quello predefinito.
import React from "react";
import { useLogo } from "./branding";

export default function CompanyLogo({ height = 48, live = true, style }) {
  const logo = useLogo(live);
  return (
    <img src={logo} alt="Logo del locale" data-testid="company-logo"
      style={{ height, maxWidth: "100%", objectFit: "contain", display: "block", ...style }} />
  );
}

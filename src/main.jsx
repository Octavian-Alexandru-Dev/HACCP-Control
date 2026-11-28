import React from "react";
import ReactDOM from "react-dom/client";
import App from "./app/App.jsx";
import { GlobalStyle } from "./ui/shared.jsx";

// GlobalStyle is mounted once here, not per-screen: it defines the CSS
// custom properties (--bg, --primary, ...) every view relies on via
// var(--x) in inline styles. Rendering it at the true root means it never
// unmounts when navigating between areas — a per-screen copy would
// disappear the instant that screen's component unmounts, breaking every
// color in the app until the next screen re-added its own.
ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <GlobalStyle />
    <App />
  </React.StrictMode>
);

// Service worker (public/sw.js): l'app si apre anche offline. Solo nella
// build di produzione: in sviluppo intralcerebbe il ricaricamento a caldo.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((err) => console.error("[sw] Registrazione non riuscita:", err));
  });
}

// Temi dell'app: gli stessi del menù digitale (masseria-menu-firebase,
// src/shared.jsx THEMES), con gli stessi nomi e identificativi, così chi
// passa dalla cassa al tablet HACCP ritrova la stessa grafica.
//
// Differenze rispetto al menù, volute:
// - ogni tema ha anche una versione scura (cucina con poca luce a fine
//   servizio); "Notte di Cirò" è già scuro e resta tale;
// - `bgAlt` non è mai bianco puro: qui serve a evidenziare la voce attiva e
//   le righe al passaggio del dito (nel menù i temi "su bianco" lo tengono
//   bianco per le foto dei piatti, che qui non ci sono);
// - gli accenti troppo chiari sullo sfondo (oro di "Calabria Rustica") sono
//   scuriti quanto basta per restare leggibili.
// Contrasti verificati da tests/settings.spec.js (WCAG 2.1 AA): testo ≥ 4,5:1
// sullo sfondo e sulle schede, accento (icone, barra attiva) ≥ 3:1.
//
// Modulo puro, senza React né Firebase: lo usano GlobalStyle (shared.jsx),
// la schermata Impostazioni e i test.

const ROBOTO = "'Roboto', system-ui, -apple-system, 'Segoe UI', sans-serif";
const FRAUNCES = "'Fraunces', Georgia, serif";
const WORK_SANS = "'Work Sans', system-ui, -apple-system, 'Segoe UI', sans-serif";

// Colori di stato: uguali in tutti i temi chiari / in tutti i temi scuri,
// così "fuori range" ha sempre lo stesso aspetto.
const LIGHT_STATUS = {
  danger: "#b03a2e", dangerSoft: "#FBEAE7", warn: "#9a5c00", warnSoft: "#FBF1E0", ok: "#2e7d4f",
};
const DARK_STATUS = {
  danger: "#E5726B", dangerSoft: "#3A211F", warn: "#E0A040", warnSoft: "#3A2D18", ok: "#5DB585",
};

// Scuro neutro (quello storico dell'app), con l'accento del tema.
const neutralDark = (accent, primary = "#F2F2F2") => ({
  bg: "#141414", bgAlt: "#1E1E1E", card: "#1C1C1C",
  ink: "#F2F2F2", inkSoft: "#B4B4B4", line: "rgba(255,255,255,0.14)",
  primary, primaryInk: "#141414", accent, ...DARK_STATUS,
});

export const THEMES = {
  minimal: {
    name: "Essenziale",
    fontBody: ROBOTO, fontDisplay: ROBOTO, italic: false,
    light: {
      bg: "#FFFFFF", bgAlt: "#F5F5F4", card: "#FFFFFF",
      ink: "#1A1A1A", inkSoft: "#5F5F5F", line: "rgba(0,0,0,0.12)",
      primary: "#1A1A1A", primaryInk: "#FFFFFF", accent: "#A14A22", ...LIGHT_STATUS,
    },
    dark: neutralDark("#E08A5C"),
  },
  bianco_terracotta: {
    name: "Bianco Terracotta",
    fontBody: ROBOTO, fontDisplay: ROBOTO, italic: false,
    light: {
      bg: "#FFFFFF", bgAlt: "#F6F3F1", card: "#FFFFFF",
      ink: "#1C1A19", inkSoft: "#5E5751", line: "rgba(28,26,25,0.12)",
      primary: "#1C1A19", primaryInk: "#FFFFFF", accent: "#A14A22", ...LIGHT_STATUS,
    },
    dark: {
      bg: "#171412", bgAlt: "#221D1A", card: "#1D1916",
      ink: "#F3EEEA", inkSoft: "#BDB2AA", line: "rgba(243,238,234,0.14)",
      primary: "#F3EEEA", primaryInk: "#171412", accent: "#E08A5C", ...DARK_STATUS,
    },
  },
  bianco_oliva: {
    name: "Bianco Oliva",
    fontBody: WORK_SANS, fontDisplay: FRAUNCES, italic: true,
    light: {
      bg: "#FFFFFF", bgAlt: "#F3F5EE", card: "#FFFFFF",
      ink: "#1E2219", inkSoft: "#565C4D", line: "rgba(30,34,25,0.12)",
      primary: "#4F6230", primaryInk: "#FFFFFF", accent: "#4F6230", ...LIGHT_STATUS,
    },
    dark: {
      bg: "#13160F", bgAlt: "#1C2017", card: "#181B13",
      ink: "#EEF1E6", inkSoft: "#B3BAA5", line: "rgba(238,241,230,0.14)",
      primary: "#B7CC8E", primaryInk: "#13160F", accent: "#A9C07A", ...DARK_STATUS,
    },
  },
  bianco_vino: {
    name: "Bianco Vino",
    fontBody: ROBOTO, fontDisplay: ROBOTO, italic: false,
    light: {
      bg: "#FFFFFF", bgAlt: "#F7F2F3", card: "#FFFFFF",
      ink: "#1D1718", inkSoft: "#5C5355", line: "rgba(29,23,24,0.12)",
      primary: "#7A2333", primaryInk: "#FFFFFF", accent: "#7A2333", ...LIGHT_STATUS,
    },
    dark: {
      bg: "#171213", bgAlt: "#221A1C", card: "#1D1617",
      ink: "#F4ECEE", inkSoft: "#BFAFB3", line: "rgba(244,236,238,0.14)",
      primary: "#EBA9B5", primaryInk: "#171213", accent: "#E58C9C", ...DARK_STATUS,
    },
  },
  rustica: {
    name: "Calabria Rustica",
    fontBody: WORK_SANS, fontDisplay: FRAUNCES, italic: true,
    light: {
      bg: "#F2E9D4", bgAlt: "#E8D9B7", card: "#FBF6E9",
      ink: "#2B2115", inkSoft: "#5B4A34", line: "rgba(43,33,21,0.18)",
      primary: "#6E2A2A", primaryInk: "#FBF6E9", accent: "#8A5A12", ...LIGHT_STATUS,
    },
    dark: {
      bg: "#1C1611", bgAlt: "#272018", card: "#221B14",
      ink: "#F2E9D4", inkSoft: "#CDBB98", line: "rgba(242,233,212,0.16)",
      primary: "#E3BE73", primaryInk: "#1C1611", accent: "#D9A94E", ...DARK_STATUS,
    },
  },
  uliveto: {
    name: "Uliveto",
    fontBody: WORK_SANS, fontDisplay: FRAUNCES, italic: true,
    light: {
      bg: "#F4F1E4", bgAlt: "#E7E6D2", card: "#FBFAF1",
      ink: "#2A2F1E", inkSoft: "#525A3E", line: "rgba(42,47,30,0.18)",
      primary: "#4B5A38", primaryInk: "#FBFAF1", accent: "#9C4F24", ...LIGHT_STATUS,
    },
    dark: {
      bg: "#161812", bgAlt: "#20231A", card: "#1B1D16",
      ink: "#F0EEE0", inkSoft: "#B8BBA2", line: "rgba(240,238,224,0.14)",
      primary: "#C3CF9F", primaryInk: "#161812", accent: "#E0915F", ...DARK_STATUS,
    },
  },
  ciro: {
    name: "Notte di Cirò",
    fontBody: WORK_SANS, fontDisplay: FRAUNCES, italic: true,
    darkOnly: true,
    dark: {
      bg: "#221A17", bgAlt: "#2E241F", card: "#2A211C",
      ink: "#F2E9D4", inkSoft: "#D8C6A0", line: "rgba(242,233,212,0.18)",
      primary: "#D9B26B", primaryInk: "#221A17", accent: "#D9B26B", ...DARK_STATUS,
    },
  },
};

export const DEFAULT_THEME = "minimal";

export const MODES = [
  { id: "auto", label: "Automatico", hint: "come il dispositivo" },
  { id: "light", label: "Chiaro" },
  { id: "dark", label: "Scuro" },
];

export const DEFAULT_APPEARANCE = { theme: DEFAULT_THEME, mode: "auto" };

// Qualsiasi valore salvato (anche vecchio o manomesso) diventa un aspetto valido.
export function normalizeAppearance(value) {
  const theme = THEMES[value?.theme] ? value.theme : DEFAULT_THEME;
  const mode = MODES.some((m) => m.id === value?.mode) ? value.mode : "auto";
  return { theme, mode };
}

// Colori effettivi di un tema in una modalità ("light" | "dark").
export function themeTokens(themeId, scheme) {
  const t = THEMES[themeId] || THEMES[DEFAULT_THEME];
  return t.darkOnly || scheme === "dark" ? t.dark : t.light;
}

const CSS_NAMES = {
  bg: "--bg", bgAlt: "--bg-alt", card: "--card", ink: "--ink", inkSoft: "--ink-soft", line: "--line",
  primary: "--primary", primaryInk: "--primary-ink", accent: "--accent", danger: "--danger",
  dangerSoft: "--danger-soft", warn: "--warn", warnSoft: "--warn-soft", ok: "--ok",
};

const declarations = (tokens) => Object.entries(CSS_NAMES).map(([k, name]) => `${name}: ${tokens[k]};`).join(" ");

// Regole CSS delle variabili (--bg, --ink, …) per l'aspetto scelto.
// "auto" segue l'impostazione chiaro/scuro del dispositivo.
export function appearanceCss(value) {
  const { theme: id, mode } = normalizeAppearance(value);
  const t = THEMES[id];
  const fonts = `--font-body: ${t.fontBody}; --font-display: ${t.fontDisplay}; --display-style: ${t.italic ? "italic" : "normal"};`;
  if (t.darkOnly || mode === "dark") {
    return `:root { ${declarations(t.dark)} ${fonts} --radius: 12px; color-scheme: dark; }`;
  }
  if (mode === "light") {
    return `:root { ${declarations(t.light)} ${fonts} --radius: 12px; color-scheme: light; }`;
  }
  return `:root { ${declarations(t.light)} ${fonts} --radius: 12px; color-scheme: light dark; }
      @media (prefers-color-scheme: dark) { :root { ${declarations(t.dark)} color-scheme: dark; } }`;
}

// Rapporto di contrasto WCAG 2.1 tra due colori #RRGGBB (usato dai test).
export function contrastRatio(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

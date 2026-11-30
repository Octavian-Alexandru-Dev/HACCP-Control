import { defineConfig, devices } from "@playwright/test";

// L'intera suite gira contro gli emulatori Firebase locali (Docker), mai
// contro un progetto reale: globalSetup li avvia e li popola con dati demo
// (tests/global-setup.js), globalTeardown li spegne (tests/global-teardown.js),
// e il server Vite qui sotto viene avviato con VITE_USE_FIREBASE_EMULATOR=true
// così l'app si collega all'emulatore invece che a ".env".
export default defineConfig({
  testDir: "./tests",
  globalSetup: "./tests/global-setup.js",
  globalTeardown: "./tests/global-teardown.js",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  timeout: 15_000,
  use: {
    baseURL: "http://localhost:5173",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, testIgnore: /(piano-haccp|magazzino-rigoroso|demo-data|installazione)\.spec\.js/ },
    // L'importazione del piano HACCP cambia stato globale (settings/plan,
    // moduli attivi, calendario della dashboard): gira da sola, dopo tutti
    // gli altri spec, così non interferisce con i test in parallelo. Lo
    // stesso vale per i dati demo (modalità demo dell'admin, rimozione di
    // tutti i dati demo).
    { name: "piano", use: { ...devices["Desktop Chrome"] }, testMatch: /(piano-haccp|magazzino-rigoroso|demo-data)\.spec\.js/, dependencies: ["chromium"] },
    // Modalità installazione (demo/installazione): cambia le regole per
    // tutto il database e mostra un banner su ogni schermata, quindi gira
    // per ultima, da sola.
    { name: "installazione", use: { ...devices["Desktop Chrome"] }, testMatch: /installazione\.spec\.js/, dependencies: ["piano"] },
  ],
  webServer: [
    {
      command: "npm run dev",
      url: "http://localhost:5173",
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: {
        VITE_USE_FIREBASE_EMULATOR: "true",
        VITE_DEMO_MODE: "true",
        VITE_FIREBASE_API_KEY: "demo-key",
        VITE_FIREBASE_PROJECT_ID: "demo-haccp-test",
        VITE_CLOUDINARY_CLOUD_NAME: "",
        VITE_CLOUDINARY_UPLOAD_PRESET: "",
      },
    },
    // Build "di produzione" (senza VITE_DEMO_MODE, con service worker)
    // servita da vite preview, sempre contro l'emulatore: la usa
    // tests/production-build.spec.js.
    {
      command: "vite build --outDir dist-prodlike --emptyOutDir && vite preview --outDir dist-prodlike --port 4174 --strictPort",
      url: "http://localhost:4174",
      reuseExistingServer: false,
      timeout: 90_000,
      env: {
        VITE_USE_FIREBASE_EMULATOR: "true",
        VITE_FIREBASE_API_KEY: "demo-key",
        VITE_FIREBASE_PROJECT_ID: "demo-haccp-test",
        VITE_CLOUDINARY_CLOUD_NAME: "",
        VITE_CLOUDINARY_UPLOAD_PRESET: "",
      },
    },
  ],
});

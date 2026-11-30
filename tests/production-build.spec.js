import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_ADMIN } from "./test-env";

// Build "di produzione" (vite build + preview, senza VITE_DEMO_MODE),
// collegata all'emulatore: vedi il secondo webServer in playwright.config.js.
const PROD = "http://localhost:4174";

test.describe("Build di produzione", () => {
  test("niente generatore di dati demo: né in navigazione, né via URL, né in Impostazioni", async ({ page }) => {
    await page.goto(`${PROD}/`);
    await staffLogin(page, TEST_ADMIN);
    await expect(page.getByTestId("todo-card")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Dati demo" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Anagrafica" })).toBeVisible(); // admin vero, solo senza demo

    await page.goto(`${PROD}/?sezione=demo`);
    await expect(page.getByTestId("todo-card")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/solo per demo\/test/i)).toHaveCount(0);

    // Né la modalità demo in Impostazioni.
    await page.goto(`${PROD}/?sezione=impostazioni`);
    await expect(page.getByRole("region", { name: "Aspetto" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("region", { name: "Modalità demo" })).toHaveCount(0);
    // La sezione c'è, ma spiega solo perché qui il generatore non esiste.
    const demo = page.getByRole("region", { name: "Dati demo" });
    await expect(demo).toContainText(/solo nell'ambiente di demo/i);
    await expect(demo.getByRole("button")).toHaveCount(0);
  });

  test("l'app si riapre senza connessione (service worker) e lo dice", async ({ page, context }) => {
    test.setTimeout(60_000);
    await page.goto(`${PROD}/`);
    await staffLogin(page, TEST_ADMIN);
    await expect(page.getByTestId("todo-card")).toBeVisible({ timeout: 15_000 });
    // Il service worker deve controllare la pagina (al primo avvio serve un
    // ricaricamento perché la prenda in carico).
    await page.evaluate(() => globalThis.navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!globalThis.navigator.serviceWorker.controller)).toBe(true);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText("HACCP Control").first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("sync-banner")).toContainText(/offline/i);
    await context.setOffline(false);
  });
  // Area privata: fuori dai motori di ricerca, ma con icona, anteprima e
  // installazione sul telefono come un'app (index.html, public/).
  test("fuori dai motori di ricerca, con icona, manifest e zoom consentito", async ({ page, request }) => {
    const robots = await request.get(`${PROD}/robots.txt`);
    expect(robots.ok()).toBe(true);
    expect(await robots.text()).toMatch(/User-agent: \*\s+Disallow: \/\s*$/m);

    await page.goto(`${PROD}/`);
    await expect(page).toHaveTitle("HACCP — Fattoria della Piana");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /HACCP/);
    // Si può ingrandire con due dita (accessibilità).
    await expect(page.locator('meta[name="viewport"]')).not.toHaveAttribute("content", /maximum-scale|user-scalable=no/);

    const manifest = await (await request.get(`${PROD}/manifest.webmanifest`)).json();
    expect(manifest.short_name).toBe("HACCP");
    expect(manifest.display).toBe("standalone");
    for (const href of [...manifest.icons.map((i) => i.src), "/favicon-32.png", "/apple-touch-icon.png"]) {
      const res = await request.get(`${PROD}${href}`);
      expect(res.ok(), href).toBe(true);
      expect(res.headers()["content-type"], href).toContain("image/png");
    }
  });
});

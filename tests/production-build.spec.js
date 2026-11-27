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
});

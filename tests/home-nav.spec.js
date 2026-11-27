import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_ADMIN, TEST_OPERATOR, LOT_MOZZARELLA } from "./test-env";
import { resetNavPrefsByName } from "./firestore-cleanup";

const RUN_ID = Math.floor(Math.random() * 1000);
const FREEZER_VALUE = (-18.1 - (RUN_ID % 30) / 10).toFixed(1); // -18,1 … -21,0: nel range del freezer

test.describe("Home e navigazione", () => {
  test("Home con la situazione per area, barra laterale fissa con voce attiva", async ({ page }) => {
    await page.goto("/?sezione=temperature");
    await staffLogin(page, TEST_ADMIN);
    // Una lettura del freezer, che la Home deve riportare.
    await page.getByRole("button", { name: "Cucina" }).click();
    const freezer = page.locator(".hc-card", { hasText: "Freezer" }).first();
    await freezer.getByPlaceholder("°C").fill(FREEZER_VALUE);
    await freezer.getByRole("button", { name: /registra/i }).click();
    await expect(freezer).toContainText(FREEZER_VALUE.replace(".", ","));

    // La barra laterale resta visibile anche dentro una sezione.
    const nav = page.getByRole("navigation", { name: "Sezioni" });
    await expect(nav.getByRole("button", { name: "Temperature frigo" })).toHaveAttribute("aria-current", "page");
    await nav.getByRole("button", { name: "Home" }).click();
    await expect(nav.getByRole("button", { name: "Home" })).toHaveAttribute("aria-current", "page");

    const areas = page.getByRole("region", { name: "Situazione per area" });
    for (const id of ["area-temperature", "area-pulizie", "area-registri", "area-lotti", "area-produzioni", "area-nc", "area-piano"]) {
      await expect(areas.getByTestId(id)).toBeVisible();
    }
    await expect(areas.getByTestId("area-temperature")).toContainText(`${FREEZER_VALUE.replace(".", ",")} °C`, { timeout: 10_000 });
    await expect(areas.getByTestId("area-lotti")).toContainText(LOT_MOZZARELLA.product);
    await expect(areas.getByTestId("area-registri")).toContainText("Cotture");

    // "Apri" porta alla sezione, la voce diventa attiva.
    await areas.getByRole("button", { name: "Apri Magazzino lotti" }).click();
    await expect(nav.getByRole("button", { name: "Lotti, scadenze, tracciabilità" })).toHaveAttribute("aria-current", "page");
  });

  test("Impostazioni → menu laterale: nascondi, riordina, persiste, ripristina", async ({ page }) => {
    test.setTimeout(45_000);
    try {
      await page.goto("/");
      await staffLogin(page, TEST_OPERATOR);
      const nav = page.getByRole("navigation", { name: "Sezioni" });
      const daily = nav.getByRole("group", { name: "Controlli quotidiani" });
      await expect(daily.getByRole("button", { name: "Olio di frittura" })).toBeVisible({ timeout: 10_000 });

      // La personalizzazione sta in Impostazioni, non più nella barra.
      await expect(nav.getByRole("button", { name: /personalizza menù/i })).toHaveCount(0);
      await nav.getByRole("button", { name: "Impostazioni", exact: true }).click();
      const editor = page.getByTestId("nav-editor");
      await editor.getByRole("button", { name: "Nascondi Olio di frittura" }).click();
      await expect(editor.getByRole("button", { name: "Mostra Olio di frittura" })).toBeVisible();
      await editor.getByRole("button", { name: "Sposta su Abbattimento" }).click();

      // La barra laterale si aggiorna subito.
      await expect(daily.getByRole("button", { name: "Olio di frittura" })).toHaveCount(0);
      const order = async () => (await daily.getByRole("button").allInnerTexts()).map((t) => t.trim());
      await expect.poll(async () => { const o = await order(); return o.indexOf("Abbattimento") < o.indexOf("Cotture"); }).toBe(true);

      // Impostazioni non si può nascondere (non ci sarebbe modo di tornarci).
      await expect(editor.getByRole("button", { name: "Nascondi Impostazioni" })).toHaveCount(0);
      await expect(editor.getByLabel("Impostazioni sempre visibile")).toBeVisible();

      // Salvato sull'utente: resta dopo un ricaricamento.
      await page.reload();
      await expect(daily.getByRole("button", { name: "Cotture" })).toBeVisible({ timeout: 10_000 });
      await expect(daily.getByRole("button", { name: "Olio di frittura" })).toHaveCount(0);
      expect((await order()).indexOf("Abbattimento")).toBeLessThan((await order()).indexOf("Cotture"));

      // Ripristina: tutto come prima.
      await page.getByTestId("nav-editor").getByRole("button", { name: /ripristina/i }).click();
      await expect(daily.getByRole("button", { name: "Olio di frittura" })).toBeVisible({ timeout: 10_000 });
      await expect.poll(async () => { const o = await order(); return o.indexOf("Cotture") < o.indexOf("Abbattimento"); }).toBe(true);
    } finally {
      await resetNavPrefsByName("Operatore di test");
    }
  });

  test("su telefono: Home con tutte le sezioni e Impostazioni", async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 851 });
    await page.goto("/");
    await staffLogin(page, TEST_ADMIN);
    await expect(page.getByRole("region", { name: "Situazione per area" })).toBeVisible({ timeout: 10_000 });
    const nav = page.getByRole("navigation", { name: "Sezioni" });
    await expect(nav).toHaveCount(1);
    await expect(nav.getByRole("button", { name: "Impostazioni", exact: true })).toBeVisible();
    const overflow = await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

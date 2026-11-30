import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_ADMIN, TEST_OPERATOR } from "./test-env";
import { resetHintsByName, hintsByName } from "./firestore-cleanup";

// Banner della Home finché il manuale HACCP non è importato (solo admin):
// "Importa ora" porta a Impostazioni → Piano HACCP; "Ricordamelo domani" e
// "Non ricordarmelo più" lo nascondono e la scelta resta sull'account.
// Seriale: i test cambiano gli avvisi dello stesso admin.
test.describe.configure({ mode: "serial" });

test.describe("Banner: importa il manuale HACCP", () => {
  test.afterEach(async () => { await resetHintsByName("Valentin"); });

  test("l'admin lo vede e da lì arriva all'importazione in Impostazioni; l'operatore no", async ({ page, browser }) => {
    await page.goto("/");
    await staffLogin(page, TEST_ADMIN);
    const banner = page.getByRole("region", { name: "Importa il manuale HACCP" });
    await expect(banner).toBeVisible({ timeout: 10_000 });
    // Il vecchio pulsante in alto nella Home non c'è più.
    await expect(page.getByRole("button", { name: "Importa il manuale HACCP" })).toHaveCount(0);
    await banner.getByRole("button", { name: "Importa ora" }).click();
    await expect(page.getByRole("region", { name: "Piano HACCP" })).toBeVisible();
    await expect(page.getByRole("button", { name: /scegli file del piano/i })).toBeVisible();

    const other = await browser.newPage();
    await other.goto("/");
    await staffLogin(other, TEST_OPERATOR);
    await expect(other.getByTestId("plan-badge")).toBeVisible({ timeout: 10_000 });
    await expect(other.getByRole("region", { name: "Importa il manuale HACCP" })).toHaveCount(0);
    await other.close();
  });

  test("ricordamelo domani: sparisce e resta nascosto anche ricaricando", async ({ page }) => {
    await page.goto("/");
    await staffLogin(page, TEST_ADMIN);
    const banner = page.getByRole("region", { name: "Importa il manuale HACCP" });
    await banner.getByRole("button", { name: "Ricordamelo domani" }).click({ timeout: 10_000 });
    await expect(banner).toHaveCount(0);
    await expect.poll(async () => (await hintsByName("Valentin")).importaManuale, { timeout: 10_000 }).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await page.reload();
    await expect(page.getByTestId("plan-badge")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("region", { name: "Importa il manuale HACCP" })).toHaveCount(0);
  });

  test("non ricordarmelo più: non torna; l'importazione resta in Impostazioni", async ({ page }) => {
    await page.goto("/");
    await staffLogin(page, TEST_ADMIN);
    await page.getByRole("region", { name: "Importa il manuale HACCP" }).getByRole("button", { name: "Non ricordarmelo più" }).click({ timeout: 10_000 });
    await expect(page.getByRole("region", { name: "Importa il manuale HACCP" })).toHaveCount(0);
    await expect.poll(async () => (await hintsByName("Valentin")).importaManuale, { timeout: 10_000 }).toBe("mai");
    await page.reload();
    await expect(page.getByTestId("plan-badge")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("region", { name: "Importa il manuale HACCP" })).toHaveCount(0);
    await page.goto("/?sezione=impostazioni");
    await expect(page.getByRole("region", { name: "Piano HACCP" })).toBeVisible({ timeout: 10_000 });
  });
});

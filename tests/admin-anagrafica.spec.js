import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_ADMIN } from "./test-env";
import { deleteTestZoneByName, deleteTestEquipmentByName } from "./firestore-cleanup";

// Suffisso randomizzato ad ogni run per non collidere con un eventuale
// residuo lasciato da un run precedente interrotto a metà (stesso principio
// di TABLE_NUMBER nel progetto del menù digitale).
const RUN_ID = Math.floor(Math.random() * 100000);
const ZONE_NAME = `Zona test ${RUN_ID}`;
const EQUIPMENT_NAME = `Frigo test ${RUN_ID}`;

test.describe("Anagrafica (admin)", () => {
  test.afterEach(async () => {
    await deleteTestEquipmentByName(EQUIPMENT_NAME);
    await deleteTestZoneByName(ZONE_NAME);
  });

  test("crea una zona e un apparecchio, poi lo si vede nell'elenco", async ({ page }) => {
    await page.goto("/?sezione=anagrafica");
    await staffLogin(page, TEST_ADMIN);

    await expect(page.getByText("Zone", { exact: true })).toBeVisible({ timeout: 10_000 });

    await page.getByPlaceholder(/nome nuova zona/i).fill(ZONE_NAME);
    await page.getByRole("button", { name: /aggiungi/i }).click();
    await expect(page.getByText(ZONE_NAME, { exact: true })).toBeVisible({ timeout: 10_000 });

    await page.getByRole("button", { name: /^nuovo$/i }).click();
    await page.getByLabel(/nome apparecchio/i).fill(EQUIPMENT_NAME);
    await page.getByLabel(/^zona$/i).selectOption({ label: ZONE_NAME });
    await page.getByLabel(/temperatura minima/i).fill("0");
    await page.getByLabel(/temperatura massima/i).fill("4");
    await page.getByRole("button", { name: /^salva$/i }).click();

    await expect(page.getByText(EQUIPMENT_NAME, { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(`${ZONE_NAME} · 0° / 4°C`)).toBeVisible();

    // Nomi distinti: un secondo apparecchio con lo stesso nome (anche con
    // maiuscole diverse) viene rifiutato con un suggerimento.
    await page.getByRole("button", { name: /^nuovo$/i }).click();
    await page.getByLabel(/nome apparecchio/i).fill(EQUIPMENT_NAME.toUpperCase());
    await page.getByLabel(/^zona$/i).selectOption({ label: ZONE_NAME });
    await page.getByLabel(/temperatura minima/i).fill("-22");
    await page.getByLabel(/temperatura massima/i).fill("-18");
    await page.getByRole("button", { name: /^salva$/i }).click();
    await expect(page.getByText(/esiste già un apparecchio chiamato/i)).toBeVisible();
    await page.getByRole("button", { name: /^annulla$/i }).click();
    await expect(page.getByText(EQUIPMENT_NAME, { exact: true })).toHaveCount(1);

    // Eliminare chiede conferma: annullando l'apparecchio resta.
    page.once("dialog", (d) => d.dismiss());
    await page.getByRole("button", { name: `Elimina ${EQUIPMENT_NAME}` }).click();
    await expect(page.getByText(EQUIPMENT_NAME, { exact: true })).toBeVisible();
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: `Elimina ${EQUIPMENT_NAME}` }).click();
    await expect(page.getByText(EQUIPMENT_NAME, { exact: true })).toHaveCount(0, { timeout: 10_000 });

    // Il locale, ora vuoto, si elimina (sempre con conferma).
    page.once("dialog", (d) => d.accept());
    const zoneRow = page.locator(".hc-row", { hasText: ZONE_NAME });
    await zoneRow.getByRole("button", { name: "Elimina zona" }).click();
    await expect(page.getByText(ZONE_NAME, { exact: true })).toHaveCount(0, { timeout: 10_000 });
  });
});

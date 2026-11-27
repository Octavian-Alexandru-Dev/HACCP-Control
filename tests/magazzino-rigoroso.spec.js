import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_ADMIN, SUPPLIER_CASEIFICIO } from "./test-env";
import { deleteTestRegisterEntriesByProduct, strictIngredientsOnServer } from "./firestore-cleanup";

// "Ingredienti solo da magazzino" (settings/inventory.strictIngredients):
// impostazione globale, quindi gira nel progetto Playwright "piano", da
// solo dopo gli altri spec, e la rispegne sempre alla fine.
const RUN_ID = Math.floor(Math.random() * 100000);
const UNKNOWN = `Articolo inesistente ${RUN_ID}`;

test("modalità rigorosa: niente ingredienti scritti a mano né merce fuori anagrafica", async ({ page }) => {
  await page.goto("/?sezione=articoli");
  await staffLogin(page, TEST_ADMIN);
  const strict = page.getByLabel("Ingredienti solo da magazzino");
  await expect(strict).toBeEnabled({ timeout: 10_000 });
  try {
    await strict.check();
    // Scrittura non attesa dall'app (offline-first): prima di cambiare
    // pagina aspetta che sia arrivata al server.
    await expect.poll(strictIngredientsOnServer, { timeout: 10_000 }).toBe(true);

    await page.goto("/?sezione=ricette");
    await expect(page.getByText(/ingredienti solo da magazzino: attivo/i)).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: /nuova ricetta/i }).click();
    await expect(page.getByLabel("Ingrediente 1", { exact: true }).locator("option", { hasText: "Scritto a mano" })).toHaveCount(0);

    await page.goto("/?sezione=registro&registro=accettazione");
    await page.getByLabel(/^fornitore/i).selectOption({ label: SUPPLIER_CASEIFICIO });
    await page.getByLabel(/^prodotto/i).fill(UNKNOWN);
    await page.getByLabel(/^lotto del fornitore/i).fill(`X-${RUN_ID}`);
    await page.getByLabel(/^scadenza/i).fill("2099-12-31");
    await page.getByRole("button", { name: /^registra$/i }).click();
    await expect(page.getByRole("alert")).toContainText(/non è tra gli articoli di magazzino/i);
    await expect(page.getByTestId("register-entry").filter({ hasText: UNKNOWN })).toHaveCount(0);
  } finally {
    await page.goto("/?sezione=articoli");
    const off = page.getByLabel("Ingredienti solo da magazzino");
    await expect(off).toBeEnabled({ timeout: 10_000 });
    // Dopo il cambio pagina la spunta parte spenta finché non arriva
    // l'impostazione: aspettala, altrimenti uncheck() non fa nulla.
    if (await strictIngredientsOnServer()) await expect(off).toBeChecked({ timeout: 10_000 });
    await off.uncheck();
    await expect(off).not.toBeChecked();
    await expect.poll(strictIngredientsOnServer, { timeout: 10_000 }).toBe(false);
    await deleteTestRegisterEntriesByProduct(UNKNOWN);
  }
});

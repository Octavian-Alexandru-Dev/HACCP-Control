import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_ADMIN, TEST_OPERATOR } from "./test-env";
import { deleteTestSupplierByName, deleteTestRecipeByName, deleteTestRegisterEntriesByProduct } from "./firestore-cleanup";

const RUN_ID = Math.floor(Math.random() * 100000);
const SUPPLIER = `Fornitore test ${RUN_ID}`;
const RECIPE = `Ricetta test ${RUN_ID}`;
const PRODUCT = `Lasagna test ${RUN_ID}`;

test.describe("Amministrazione: fornitori, ricette, moduli, backup, report", () => {
  test.afterEach(async () => {
    await deleteTestSupplierByName(SUPPLIER);
    await deleteTestRecipeByName(RECIPE);
    await deleteTestRegisterEntriesByProduct(PRODUCT);
  });

  test("fornitore: si crea in Anagrafica e compare nell'Accettazione merce", async ({ page }) => {
    await page.goto("/?sezione=anagrafica");
    await staffLogin(page, TEST_ADMIN);
    await page.getByRole("button", { name: /nuovo fornitore/i }).click();
    await page.getByLabel(/ragione sociale/i).fill(SUPPLIER);
    await page.getByLabel(/prodotti forniti/i).fill("Farine");
    await page.getByRole("form", { name: "Fornitore" }).getByRole("button", { name: /^salva$/i }).click();
    await expect(page.getByText(SUPPLIER, { exact: true })).toBeVisible({ timeout: 10_000 });

    await page.goto("/?sezione=registro&registro=accettazione");
    await expect(page.getByLabel(/^fornitore/i).locator("option", { hasText: SUPPLIER })).toHaveCount(1, { timeout: 10_000 });
  });

  // Contratto cambiato con la predisposizione del Magazzino: gli
  // ingredienti sono righe (articolo di magazzino o, nel periodo
  // transitorio, scritto a mano) con dose e unità, non più un testo libero.
  test("ricetta: ingredienti dal magazzino e scritti a mano, allergeni ereditati, poi nelle Produzioni", async ({ page }) => {
    test.setTimeout(45_000); // molti passaggi: sotto carico supera i 15 s predefiniti
    await page.goto("/?sezione=ricette");
    await staffLogin(page, TEST_ADMIN);
    await page.getByRole("button", { name: /nuova ricetta/i }).click();
    // Senza ingredienti non si salva.
    await page.getByLabel(/nome ricetta/i).fill(RECIPE);
    await page.getByRole("button", { name: /salva ricetta/i }).click();
    await expect(page.getByRole("alert")).toContainText(/almeno un ingrediente/i);

    // 1: scritto a mano (transitorio), con il suo allergene aggiunto a mano.
    await page.getByLabel("Ingrediente 1", { exact: true }).selectOption({ label: "Scritto a mano (non collegato)" });
    await page.getByLabel("Nome ingrediente 1").fill("Farina 00");
    await page.getByLabel("Dose ingrediente 1").fill("0,5");
    await page.getByRole("group", { name: "Allergeni aggiunti a mano" }).getByLabel("Cereali con glutine").check();
    // 2: articolo di magazzino, il suo allergene arriva da solo.
    await page.getByRole("button", { name: /aggiungi ingrediente/i }).click();
    await page.getByLabel("Ingrediente 2", { exact: true }).selectOption({ label: "Mozzarella fior di latte" });
    await page.getByLabel("Dose ingrediente 2").fill("200");
    await page.getByLabel("Unità ingrediente 2").selectOption("g");
    await expect(page.getByTestId("recipe-allergens")).toContainText("Dagli articoli: Latte e lattosio");
    await expect(page.getByRole("group", { name: "Allergeni aggiunti a mano" }).getByLabel(/latte e lattosio/i)).toBeDisabled();
    await expect(page.getByTestId("recipe-cost")).toContainText(/parziale.*farina 00/i);

    await page.getByRole("button", { name: /salva ricetta/i }).click();
    const row = page.getByTestId("recipe-row").filter({ hasText: RECIPE });
    await expect(row).toContainText("Farina 00 0,5 kg, Mozzarella fior di latte 200 g", { timeout: 10_000 });
    await expect(row).toContainText("Allergeni: Latte e lattosio, Cereali con glutine");
    await expect(row).toContainText("1 non collegato");
    await expect(row).toContainText("(parziale)");

    await page.goto("/?sezione=produzioni");
    await expect(page.getByLabel(/^ricetta/i).locator("option", { hasText: RECIPE })).toHaveCount(1, { timeout: 10_000 });
  });

  test("moduli: un registro disattivato sparisce dalla dashboard e torna riattivandolo", async ({ page }) => {
    await page.goto("/?sezione=anagrafica");
    await staffLogin(page, TEST_ADMIN);
    // "Rifiuti e scarti" non è usato da nessun altro test in parallelo.
    const toggle = page.getByRole("checkbox", { name: "Rifiuti e scarti" });
    await expect(toggle).toBeChecked({ timeout: 10_000 });
    await expect(toggle).toBeEnabled();
    try {
      await toggle.uncheck();
      await page.getByRole("button", { name: "Torna indietro" }).click();
      await expect(page.getByRole("navigation", { name: "Sezioni" }).getByRole("button", { name: "Cotture", exact: true })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Sezioni" }).getByRole("button", { name: "Rifiuti e scarti" })).toHaveCount(0);
    } finally {
      await page.goto("/?sezione=anagrafica");
      // Prima lo stato salvato (spento), poi la riattivazione.
      const again = page.getByRole("checkbox", { name: "Rifiuti e scarti" });
      await expect(again).not.toBeChecked({ timeout: 10_000 });
      await again.check();
    }
    await page.getByRole("button", { name: "Torna indietro" }).click();
    await expect(page.getByRole("navigation", { name: "Sezioni" }).getByRole("button", { name: "Rifiuti e scarti" })).toBeVisible({ timeout: 10_000 });
  });

  test("backup: scarica un JSON con tutte le collection", async ({ page }) => {
    await page.goto("/?sezione=anagrafica");
    await staffLogin(page, TEST_ADMIN);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: /scarica backup completo/i }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^haccp-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const data = JSON.parse(await (await import("node:fs/promises")).readFile(await file.path(), "utf8"));
    for (const name of ["zones", "equipment", "temperatureLogs", "registerEntries", "lots", "recipes", "suppliers"]) {
      expect(Array.isArray(data.collections[name])).toBe(true);
    }
    expect(data.collections.zones.length).toBeGreaterThan(0);
  });

  test("report PDF: include i registri a modulo con esito e operatore", async ({ page, context }) => {
    await page.goto("/?sezione=registro&registro=cotture");
    await staffLogin(page, TEST_ADMIN);
    await page.getByLabel(/^prodotto/i).fill(PRODUCT);
    await page.getByLabel(/temperatura al cuore/i).fill("88");
    await page.getByRole("button", { name: /^registra$/i }).click();
    await expect(page.getByTestId("register-entry").filter({ hasText: PRODUCT })).toBeVisible({ timeout: 10_000 });

    await page.goto("/?sezione=report");
    const popupPromise = context.waitForEvent("page");
    await page.getByRole("button", { name: /genera pdf/i }).click();
    const popup = await popupPromise;
    await expect(popup.getByRole("heading", { name: "Cotture" })).toBeVisible({ timeout: 10_000 });
    const row = popup.getByRole("row").filter({ hasText: PRODUCT });
    await expect(row).toContainText("88");
    await expect(row).toContainText("Conforme");
    await expect(row).toContainText("Admin di test");
  });

  test("guida HACCP: ricerca istantanea e nessun risultato", async ({ page }) => {
    await page.goto("/?sezione=guida");
    await staffLogin(page, TEST_OPERATOR);
    await page.getByLabel("Cerca nella guida").fill("abbattimento");
    await expect(page.getByText(/entro 90 minuti/i)).toBeVisible();
    await page.getByLabel("Cerca nella guida").fill(`zzz${RUN_ID}`);
    await expect(page.getByText(/nessuna risposta trovata/i)).toBeVisible();
  });
});

import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_ADMIN, SUPPLIER_CASEIFICIO, RECIPE_RAGU, LOT_MACINATO } from "./test-env";
import { deleteTestProductByName, deleteTestRegisterEntriesByProduct, deleteTestLotsByProduct, deleteTestLotsByProductAnd } from "./firestore-cleanup";

// Predisposizione del Magazzino: articoli (products.js, Products.jsx),
// ingredienti strutturati delle ricette, food cost, produzioni con dosi e
// lotti collegati all'articolo.
const RUN_ID = Math.floor(Math.random() * 100000);
const PRODUCT = `Pecorino test ${RUN_ID}`;
const LOT_CODE = `PR-${RUN_ID}`;

test.describe("Articoli di magazzino e food cost", () => {
  test.afterEach(async () => {
    await deleteTestRegisterEntriesByProduct(PRODUCT);
    await deleteTestLotsByProduct(PRODUCT);
    await deleteTestProductByName(PRODUCT);
    await deleteTestLotsByProductAnd(RECIPE_RAGU, "portions", 20);
    await deleteTestRegisterEntriesByProduct(RECIPE_RAGU);
  });

  test("articolo con prezzo e allergeni; la merce accettata con quel nome è un lotto dell'articolo", async ({ page }) => {
    await page.goto("/?sezione=articoli");
    await staffLogin(page, TEST_ADMIN);
    await page.getByRole("button", { name: /nuovo articolo/i }).click();
    // Validazione: nome obbligatorio, prezzo numerico.
    await page.getByRole("button", { name: /salva articolo/i }).click();
    await expect(page.getByRole("alert")).toContainText(/nome è obbligatorio/i);
    await page.getByLabel(/nome articolo/i).fill(PRODUCT);
    await page.getByLabel(/prezzo per kg/i).fill("abc");
    await page.getByRole("button", { name: /salva articolo/i }).click();
    await expect(page.getByRole("alert")).toContainText(/prezzo non valido/i);

    await page.getByLabel(/prezzo per kg/i).fill("18,50");
    await page.getByRole("group", { name: "Allergeni contenuti" }).getByLabel("Latte e lattosio").check();
    await page.getByRole("button", { name: /salva articolo/i }).click();
    const row = page.getByTestId("product-row").filter({ hasText: PRODUCT });
    await expect(row).toContainText("18,50 €/kg", { timeout: 10_000 });
    await expect(row).toContainText("Allergeni: Latte e lattosio");

    // Modifica del prezzo.
    await row.getByRole("button", { name: `Modifica ${PRODUCT}` }).click();
    await page.getByLabel(/prezzo per kg/i).fill("20");
    await page.getByRole("button", { name: /salva articolo/i }).click();
    await expect(page.getByTestId("product-row").filter({ hasText: PRODUCT })).toContainText("20,00 €/kg", { timeout: 10_000 });

    // Accettazione merce con il nome dell'articolo → lotto collegato.
    await page.goto("/?sezione=registro&registro=accettazione");
    await page.getByLabel(/^fornitore/i).selectOption({ label: SUPPLIER_CASEIFICIO });
    await page.getByLabel(/^prodotto/i).fill(PRODUCT);
    await page.getByLabel(/^lotto del fornitore/i).fill(LOT_CODE);
    await page.getByLabel(/^scadenza/i).fill("2099-12-31");
    await page.getByRole("button", { name: /^registra$/i }).click();
    await expect(page.getByTestId("register-entry").filter({ hasText: PRODUCT })).toBeVisible({ timeout: 10_000 });

    await page.goto("/?sezione=lotti");
    await page.getByLabel("Cerca lotto").fill(LOT_CODE);
    await page.getByTestId("lot-row").filter({ hasText: PRODUCT }).click();
    await expect(page.getByTestId("lot-product-link")).toContainText(`Articolo di magazzino: ${PRODUCT}`);
    await expect(page.getByText("Prezzo: 20,00 €/kg")).toBeVisible();
  });

  test("food cost della ricetta e produzione con dosi riportate alle porzioni", async ({ page }) => {
    await page.goto("/?sezione=ricette");
    await staffLogin(page, TEST_ADMIN);
    // Ragù di esempio: 1 kg × 9,50 + 1,5 l × 2,00 + 100 g × 3,00/kg = 12,80 € per 10 porzioni.
    const row = page.getByTestId("recipe-row").filter({ hasText: RECIPE_RAGU });
    await expect(row).toContainText("Food cost: 1,28 € a porzione", { timeout: 10_000 });
    await expect(row).toContainText("Allergeni: Sedano");
    await expect(row).not.toContainText("non collegat");

    // Regressione: la ricetta si sceglie appena la pagina è aperta, prima
    // che i lotti siano arrivati; il lotto FEFO va preselezionato lo stesso.
    await page.goto("/?sezione=produzioni");
    await page.getByLabel(/^ricetta/i).selectOption({ label: RECIPE_RAGU });
    await expect(page.getByLabel(/porzioni prodotte/i)).toHaveValue("10");
    await page.getByLabel(/porzioni prodotte/i).fill("20");
    const ingredients = page.getByTestId("production-ingredient");
    await expect(ingredients.filter({ hasText: "Carne macinata · 2 kg" })).toBeVisible();
    await expect(ingredients.filter({ hasText: "Sedano · 200 g" })).toBeVisible();
    // Il lotto proposto per la carne è quello dell'articolo collegato.
    const meatLot = ingredients.filter({ hasText: "Carne macinata" }).getByRole("combobox");
    await expect.poll(async () => meatLot.evaluate((el) => el.options[el.selectedIndex].text)).toContain(LOT_MACINATO.code);
    await expect(page.getByTestId("production-summary")).toContainText("Food cost: 25,60 €");
    await expect(page.getByTestId("production-summary")).toContainText("Allergeni: Sedano");

    await page.getByRole("button", { name: /registra produzione/i }).click();
    const created = page.getByRole("status").filter({ hasText: /lotto P-\d{8}-/i });
    await expect(created).toBeVisible({ timeout: 10_000 });
    const lotCode = (await created.innerText()).match(/P-\d{8}-[A-Z0-9]+/)[0];
    const entry = page.getByTestId("production-entry").filter({ hasText: lotCode });
    await expect(entry).toContainText("20 porz.");
    await expect(entry).toContainText("food cost 25,60 €");
    await expect(entry).toContainText(`Carne macinata 2 kg (${LOT_MACINATO.code})`);
  });
});

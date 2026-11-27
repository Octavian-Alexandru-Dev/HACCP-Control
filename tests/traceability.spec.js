import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_OPERATOR, SUPPLIER_CASEIFICIO, LOT_MOZZARELLA, LOT_MACINATO, RECIPE_RAGU } from "./test-env";
import { deleteTestRegisterEntriesByProduct, deleteTestLotsByProduct, deleteTestLotsByProductAnd } from "./firestore-cleanup";

const RUN_ID = Math.floor(Math.random() * 100000);
const PRODUCT = `Ricotta test ${RUN_ID}`;
const LOT_CODE = `RT-${RUN_ID}`;
const REJECTED = `Burrata respinta ${RUN_ID}`;

test.describe("Accettazione merce, lotti e tracciabilità", () => {
  test.afterEach(async () => {
    await deleteTestRegisterEntriesByProduct(PRODUCT);
    await deleteTestRegisterEntriesByProduct(REJECTED);
    await deleteTestLotsByProduct(PRODUCT);
    await deleteTestLotsByProduct(REJECTED);
    // Solo il test di rintracciabilità produce Ragù in questo run.
    await deleteTestLotsByProductAnd(RECIPE_RAGU, "quantity", `${RUN_ID} g`);
    await deleteTestRegisterEntriesByProduct(RECIPE_RAGU);
  });

  async function receive(page, { product, lot, outcome }) {
    await page.getByLabel(/^fornitore/i).selectOption({ label: SUPPLIER_CASEIFICIO });
    await page.getByLabel(/^prodotto/i).fill(product);
    await page.getByLabel(/^lotto del fornitore/i).fill(lot);
    await page.getByLabel(/^scadenza/i).fill("2099-12-31");
    if (outcome) await page.getByLabel(/^esito/i).selectOption({ label: outcome });
  }

  test("la merce accettata diventa un lotto ricercabile con il suo fornitore; quella respinta no", async ({ page }) => {
    await page.goto("/?sezione=registro&registro=accettazione");
    await staffLogin(page, TEST_OPERATOR);

    await receive(page, { product: PRODUCT, lot: LOT_CODE });
    await page.getByRole("button", { name: /^registra$/i }).click();
    await expect(page.getByTestId("register-entry").filter({ hasText: PRODUCT })).toContainText("Conforme", { timeout: 10_000 });

    // Respinta: non conforme, chiede il motivo, e non entra in magazzino.
    await receive(page, { product: REJECTED, lot: `X-${RUN_ID}`, outcome: "Respinto" });
    await expect(page.getByText(/merce respinta/i)).toBeVisible();
    await page.getByLabel("Azione correttiva").fill("Catena del freddo interrotta, reso al fornitore");
    await page.getByRole("button", { name: /^registra$/i }).click();
    await expect(page.getByTestId("register-entry").filter({ hasText: REJECTED })).toContainText("Non conforme", { timeout: 10_000 });

    await page.goto("/?sezione=lotti");
    await page.getByLabel("Cerca lotto").fill(LOT_CODE);
    const row = page.getByTestId("lot-row").filter({ hasText: PRODUCT });
    await expect(row).toBeVisible({ timeout: 10_000 });
    await row.click();
    await expect(page.getByText(`Fornitore: ${SUPPLIER_CASEIFICIO}`)).toBeVisible();

    await page.getByRole("button", { name: "Tutti i lotti" }).click();
    await page.getByLabel("Cerca lotto").fill(REJECTED);
    await expect(page.getByText("Nessun lotto")).toBeVisible();
  });

  test("ricerca per fornitore e nessun risultato", async ({ page }) => {
    await page.goto("/?sezione=lotti");
    await staffLogin(page, TEST_OPERATOR);
    await page.getByLabel("Cerca lotto").fill("aspromonte");
    await expect(page.getByTestId("lot-row").filter({ hasText: LOT_MOZZARELLA.product })).toBeVisible({ timeout: 10_000 });
    await page.getByLabel("Cerca lotto").fill(`inesistente-${RUN_ID}`);
    await expect(page.getByText(/nessun risultato/i)).toBeVisible();
  });

  test("scadenze: l'avviso della dashboard porta ai lotti in scadenza", async ({ page }) => {
    await page.goto("/");
    await staffLogin(page, TEST_OPERATOR);
    const alert = page.getByRole("button", { name: /in scadenza nei prossimi giorni/i });
    await expect(alert).toBeVisible({ timeout: 10_000 });
    await alert.click();
    await expect(page.getByRole("button", { name: "In scadenza", pressed: true })).toBeVisible();
    const row = page.getByTestId("lot-row").filter({ hasText: LOT_MOZZARELLA.product });
    await expect(row).toContainText(/scade tra 2 g/i);
  });

  test("rintracciabilità: dal lotto di un ingrediente alle produzioni che lo hanno usato", async ({ page, context }) => {
    // Produzione, etichetta e due salti nei lotti: sotto il carico della suite
    // in parallelo l'elenco dei lotti si ridisegna spesso e 15 s non bastano.
    test.setTimeout(30_000);
    await page.goto("/?sezione=produzioni");
    await staffLogin(page, TEST_OPERATOR);
    await page.getByLabel(/^ricetta/i).selectOption({ label: RECIPE_RAGU });
    // FEFO: l'unico lotto di carne macinata in magazzino è preselezionato.
    await expect(page.getByLabel("Carne macinata")).toHaveValue(/.+/);
    await page.getByLabel(/quantità prodotta/i).fill(`${RUN_ID} g`);
    await page.getByRole("button", { name: /registra produzione/i }).click();

    const created = page.getByRole("status").filter({ hasText: /lotto P-\d{8}-/i });
    await expect(created).toBeVisible({ timeout: 10_000 });
    const lotCode = (await created.innerText()).match(/P-\d{8}-[A-Z0-9]+/)[0];
    // Storico delle produzioni: la voce compare con i lotti degli ingredienti.
    await expect(page.getByTestId("production-entry").filter({ hasText: lotCode })).toContainText(LOT_MACINATO.code, { timeout: 10_000 });

    // Etichetta: lotto, allergeni in evidenza, scadenza.
    const popupPromise = context.waitForEvent("page");
    await page.getByRole("button", { name: /stampa etichetta/i }).click();
    const popup = await popupPromise;
    const label = popup.getByTestId("label");
    await expect(label).toContainText(`LOTTO ${lotCode}`, { timeout: 10_000 });
    await expect(label).toContainText(/allergeni: sedano/i);
    await expect(label).toContainText(/da consumare entro/i);
    await popup.close();

    // A valle: il lotto della carne mostra la produzione appena fatta.
    await page.goto("/?sezione=lotti");
    await page.getByLabel("Cerca lotto").fill(LOT_MACINATO.code);
    await page.getByTestId("lot-row").filter({ hasText: LOT_MACINATO.product }).click();
    const usedIn = page.getByTestId("lot-row").filter({ hasText: lotCode });
    await expect(usedIn).toBeVisible({ timeout: 10_000 });

    // A monte: dal prodotto finito si torna all'ingrediente.
    await usedIn.click();
    await expect(page.getByTestId("lot-row").filter({ hasText: LOT_MACINATO.code })).toBeVisible();
  });
});

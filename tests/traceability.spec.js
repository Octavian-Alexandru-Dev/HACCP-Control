import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_OPERATOR, SUPPLIER_CASEIFICIO, LOT_MOZZARELLA, LOT_MACINATO, RECIPE_RAGU } from "./test-env";
import { deleteTestRegisterEntriesByProduct, deleteTestLotsByProduct, deleteTestLotsByProductAnd, deleteTestRecallEntriesByProduct, countLotsByProduct } from "./firestore-cleanup";
import { recallChain, recallNonConformity } from "../src/core/lotLogic.js";

const RUN_ID = Math.floor(Math.random() * 100000);
const PRODUCT = `Ricotta test ${RUN_ID}`;
const LOT_CODE = `RT-${RUN_ID}`;
const REJECTED = `Burrata respinta ${RUN_ID}`;
const RECALLED = `Mascarpone richiamato ${RUN_ID}`;
const RECALLED_LOT = `MR-${RUN_ID}`;

test.describe("Accettazione merce, lotti e tracciabilità", () => {
  test.afterEach(async () => {
    await deleteTestRegisterEntriesByProduct(PRODUCT);
    await deleteTestRegisterEntriesByProduct(REJECTED);
    await deleteTestLotsByProduct(PRODUCT);
    await deleteTestLotsByProduct(REJECTED);
    await deleteTestRegisterEntriesByProduct(RECALLED);
    await deleteTestRecallEntriesByProduct(RECALLED);
    await deleteTestLotsByProduct(RECALLED);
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

  test("temperatura all'arrivo oltre il limite di trasporto della categoria (manuale § 3.2.3): non conforme", async ({ page }) => {
    await page.goto("/?sezione=registro&registro=accettazione");
    await staffLogin(page, TEST_OPERATOR);
    await receive(page, { product: PRODUCT, lot: LOT_CODE });
    await page.getByLabel(/^temperatura all'arrivo/i).fill("12");
    // Senza categoria (temperatura ambiente) la temperatura non si giudica.
    await expect(page.getByText(/oltre il limite/i)).toHaveCount(0);
    await page.getByLabel(/^categoria per il limite/i).selectOption({ label: "Latte pastorizzato, panna, ricotta · 0/+4 °C, max 9 °C" });
    await expect(page.getByText(/temperatura all'arrivo 12 °C oltre il limite di 9 °C/i)).toBeVisible();
    // Entro la deroga (9 °C per il latte): di nuovo conforme.
    await page.getByLabel(/^temperatura all'arrivo/i).fill("8");
    await expect(page.getByText(/oltre il limite/i)).toHaveCount(0);
  });

  test("ritiro di un prodotto non conforme (§ 7.5): lotto invendibile e non conformità aperta", async ({ page }) => {
    await page.goto("/?sezione=registro&registro=accettazione");
    await staffLogin(page, TEST_OPERATOR);
    await receive(page, { product: RECALLED, lot: RECALLED_LOT });
    await page.getByRole("button", { name: /^registra$/i }).click();
    await expect(page.getByTestId("register-entry").filter({ hasText: RECALLED })).toContainText("Conforme", { timeout: 10_000 });
    // Il lotto è scritto senza attesa (offline-first): prima di ricaricare la pagina deve essere sul server.
    await expect.poll(() => countLotsByProduct(RECALLED), { timeout: 15_000 }).toBe(1);

    await page.goto("/?sezione=lotti");
    await page.getByLabel("Cerca lotto").fill(RECALLED_LOT);
    await page.getByTestId("lot-row").filter({ hasText: RECALLED }).click({ timeout: 10_000 });
    await page.getByRole("button", { name: "Ritira prodotto" }).click();
    const form = page.getByRole("group", { name: "Ritiro prodotto" });
    await expect(form.getByRole("button", { name: "Conferma il ritiro" })).toBeDisabled();
    await form.getByLabel(/motivo del ritiro/i).fill("Richiamo del produttore per Listeria");
    await form.getByRole("button", { name: "Conferma il ritiro" }).click();
    await expect(page.getByText("Ritirato", { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("button", { name: "Ritira prodotto" })).toHaveCount(0);

    // Fuori dal magazzino: non compare più tra i lotti disponibili.
    await page.getByRole("button", { name: "Tutti i lotti" }).click();
    await page.getByRole("button", { name: "In magazzino" }).click();
    await page.getByLabel("Cerca lotto").fill(RECALLED_LOT);
    await expect(page.getByTestId("lot-row").filter({ hasText: RECALLED })).toHaveCount(0);

    // La non conformità aperta documenta il ritiro.
    await page.goto("/?sezione=registro&registro=nonconformita");
    const entry = page.getByTestId("register-entry").filter({ hasText: "Ritiro prodotto" }).first();
    await expect(entry).toBeVisible({ timeout: 10_000 });
    await expect(entry).toContainText(/aperta/i);
  });

  test("ritiro: anche le produzioni che contengono il lotto, pure indirettamente", () => {
    const lots = [
      { id: "carne", product: "Carne", code: "C1", status: "disponibile" },
      { id: "ragu", product: "Ragù", code: "P-1", status: "disponibile", ingredientLotIds: ["carne"] },
      { id: "lasagna", product: "Lasagna", code: "P-2", status: "disponibile", ingredientLotIds: ["ragu"] },
      { id: "vecchio", product: "Ragù vecchio", code: "P-0", status: "esaurito", ingredientLotIds: ["carne"] },
      { id: "altro", product: "Pesto", code: "P-3", status: "disponibile", ingredientLotIds: [] },
    ];
    expect(recallChain(lots, "carne").map((l) => l.id)).toEqual(["ragu", "lasagna"]);
    const nc = recallNonConformity(lots[0], recallChain(lots, "carne"), "  Richiamo  ");
    expect(nc.status).toBe("aperta");
    expect(nc.description).toBe("Carne, lotto C1: Richiamo");
    expect(nc.action).toContain("Ragù (lotto P-1), Lasagna (lotto P-2)");
  });
});

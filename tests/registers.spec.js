import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_OPERATOR } from "./test-env";
import { deleteTestRegisterEntriesByProduct, deleteTestRegisterEntriesByField } from "./firestore-cleanup";

// Registri "a modulo" (registers.js + RegisterView.jsx): stesso contratto
// del registro temperature — un valore non conforme non viene mai
// rifiutato, ma serve l'azione correttiva prima di poterlo salvare.
const RUN_ID = Math.floor(Math.random() * 100000);
const PRODUCT_OK = `Arrosto test ${RUN_ID}`;
const PRODUCT_KO = `Pollo test ${RUN_ID}`;
const NC_AREA = `Cella test ${RUN_ID}`;

test.describe("Registri a modulo", () => {
  test.afterEach(async () => {
    await deleteTestRegisterEntriesByProduct(PRODUCT_OK);
    await deleteTestRegisterEntriesByProduct(PRODUCT_KO);
    await deleteTestRegisterEntriesByField("area", NC_AREA);
  });

  test("Cotture: una cottura conforme si registra subito", async ({ page }) => {
    await page.goto("/");
    await staffLogin(page, TEST_OPERATOR);
    await page.getByRole("button", { name: "Cotture", exact: true }).click();

    await page.getByLabel(/^prodotto/i).fill(PRODUCT_OK);
    await page.getByLabel(/temperatura al cuore/i).fill("82");
    await page.getByRole("button", { name: /^registra$/i }).click();

    const entry = page.getByTestId("register-entry").filter({ hasText: PRODUCT_OK });
    await expect(entry).toBeVisible({ timeout: 10_000 });
    await expect(entry).toContainText("Conforme");
    await expect(entry).toContainText("Operatore di test");
  });

  test("Cotture: sotto i 75 °C chiede l'azione correttiva e salva la voce come non conforme", async ({ page }) => {
    await page.goto("/");
    await staffLogin(page, TEST_OPERATOR);
    await page.getByRole("button", { name: "Cotture", exact: true }).click();

    await page.getByLabel(/^prodotto/i).fill(PRODUCT_KO);
    await page.getByLabel(/temperatura al cuore/i).fill("62");
    await expect(page.getByText(/temperatura al cuore sotto i 75/i)).toBeVisible();
    const save = page.getByRole("button", { name: /^registra$/i });
    await expect(save).toBeDisabled();

    await page.getByLabel("Azione correttiva").fill("Ricotto fino a 80 °C");
    await expect(save).toBeEnabled();
    await save.click();

    const entry = page.getByTestId("register-entry").filter({ hasText: PRODUCT_KO });
    await expect(entry).toContainText("Non conforme", { timeout: 10_000 });
    await expect(entry).toContainText("Ricotto fino a 80 °C");

    // Il filtro "Non conformi" la mostra; il valore reale (62) resta registrato.
    await page.getByRole("button", { name: "Non conformi", exact: true }).click();
    await expect(entry).toContainText("62");
  });

  test("Campo obbligatorio mancante: niente salvataggio, messaggio chiaro", async ({ page }) => {
    await page.goto("/?sezione=registro&registro=cotture");
    await staffLogin(page, TEST_OPERATOR);
    await page.getByRole("button", { name: /^registra$/i }).click();
    await expect(page.getByRole("alert")).toContainText(/compila: prodotto/i);
  });

  test("Non conformità: aperta compare negli avvisi della dashboard e si chiude", async ({ page }) => {
    await page.goto("/?sezione=registro&registro=nonconformita");
    await staffLogin(page, TEST_OPERATOR);

    await page.getByLabel(/area \/ processo/i).fill(NC_AREA);
    await page.getByLabel(/descrizione dell'anomalia/i).fill("Guarnizione porta rovinata");
    await page.getByLabel(/^azione correttiva/i).fill("Chiamato il tecnico");
    await page.getByRole("button", { name: /^registra$/i }).click();

    const entry = page.getByTestId("register-entry").filter({ hasText: NC_AREA });
    await expect(entry).toContainText("Aperta", { timeout: 10_000 });

    await page.getByRole("button", { name: "Torna indietro" }).click();
    await expect(page.getByRole("button", { name: /non conformit[àa] apert[ae]/i })).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: /non conformit[àa] apert[ae]/i }).click();

    await entry.getByRole("button", { name: /chiudi non conformit/i }).click();
    await expect(entry).toContainText("Chiusa", { timeout: 10_000 });
    await expect(entry).toContainText("Chiusa da Operatore di test");
  });
});

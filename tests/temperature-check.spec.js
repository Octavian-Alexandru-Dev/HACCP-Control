import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_OPERATOR, ZONE_CUCINA, EQUIPMENT_FRIGO_CARNI } from "./test-env";

// Valori distinti per test, per non essere confusi con letture di un altro
// test in esecuzione in parallelo sullo stesso apparecchio seed (fullyParallel: true).
const RUN_ID = Math.floor(Math.random() * 1000);
// Un solo decimale: formatTemperature (src/shared.jsx) arrotonda sempre a
// una cifra decimale, quindi il valore generato deve già averne una sola
// perché l'assert sul testo visualizzato coincida esattamente.
const IN_RANGE_VALUE = (2 + (RUN_ID % 10) / 10).toFixed(1); // resta dentro 0/4°C
const OUT_OF_RANGE_VALUE = "12";
const CORRECTIVE_NOTE = `Nota di test ${RUN_ID}`;

test.describe("Registro temperature", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/?sezione=temperature");
    await staffLogin(page, TEST_OPERATOR);
    await expect(page.getByRole("button", { name: ZONE_CUCINA })).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: ZONE_CUCINA }).click();
  });

  test("registra un valore in range senza chiedere una nota", async ({ page }) => {
    const card = page.locator(".hc-card", { hasText: EQUIPMENT_FRIGO_CARNI }).first();
    await card.getByPlaceholder("°C").fill(IN_RANGE_VALUE);
    await card.getByRole("button", { name: /registra/i }).click();

    await expect(card.getByText(/fuori range/i)).toHaveCount(0);
    await expect(card).toContainText(IN_RANGE_VALUE.replace(".", ","));
  });

  test("blocca il salvataggio di un valore fuori range finché manca la nota, poi lo registra insieme alla nota", async ({ page }) => {
    const card = page.locator(".hc-card", { hasText: EQUIPMENT_FRIGO_CARNI }).first();
    await card.getByPlaceholder("°C").fill(OUT_OF_RANGE_VALUE);

    await expect(card.getByText(/descrivi l'azione correttiva/i)).toBeVisible();
    const saveButton = card.getByRole("button", { name: /registra/i });
    await expect(saveButton).toBeDisabled();

    await card.getByPlaceholder(/prodotto spostato/i).fill(CORRECTIVE_NOTE);
    await expect(saveButton).toBeEnabled();
    await saveButton.click();

    await expect(card).toContainText(`${OUT_OF_RANGE_VALUE},0 °C`);
    await expect(card).toContainText(CORRECTIVE_NOTE);
  });
});

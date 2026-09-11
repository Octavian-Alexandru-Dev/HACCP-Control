import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_OPERATOR, CLEANING_TASK_BANCO } from "./test-env";

test.describe("Piano di pulizia", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/?sezione=pulizie");
    await staffLogin(page, TEST_OPERATOR);
    await expect(page.getByText(CLEANING_TASK_BANCO)).toBeVisible({ timeout: 10_000 });
  });

  test("mostra prodotto/tempo di posa/DPI e segna una mansione come fatta", async ({ page }) => {
    const card = page.locator(".hc-card", { hasText: CLEANING_TASK_BANCO });
    await expect(card).toContainText("Sgrassante alcalino");
    await expect(card).toContainText("5 minuti");
    await expect(card).toContainText("Guanti");

    await card.getByRole("button", { name: /fatto/i }).click();
    await expect(card.getByText("Operatore di test")).toBeVisible({ timeout: 10_000 });
  });

  // Requisito esplicito: l'assistente non deve mai far sentire l'operatore
  // sotto pressione. L'assenza di una spunta non va quindi mai segnalata:
  // nessun linguaggio di "ritardo"/"mansione saltata" deve comparire qui.
  test("non segnala mai mansioni in ritardo o saltate", async ({ page }) => {
    await expect(page.getByText(/in ritardo|saltat|mancante/i)).toHaveCount(0);
  });
});

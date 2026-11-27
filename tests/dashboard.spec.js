import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_OPERATOR, CLEANING_TASK_BANCO } from "./test-env";

// Dashboard "Oggi" senza piano HACCP importato (controlli di base). Gli
// stati Da fare/Fatto dipendono dall'ora e dagli altri test in parallelo:
// qui si verifica la struttura e la navigazione, gli stati sono coperti in
// piano-haccp.spec.js (che gira da solo).
test.describe("Dashboard", () => {
  test("controlli di base, indicatori, scadenze e navigazione", async ({ page }) => {
    await page.goto("/");
    await staffLogin(page, TEST_OPERATOR);

    await expect(page.getByTestId("plan-badge")).toContainText(/controlli di base/i, { timeout: 10_000 });
    for (const label of ["Controlli di oggi", "Conformità 7 giorni", "Non conformità aperte", "Lotti da controllare"]) {
      await expect(page.getByTestId("kpi").filter({ hasText: label })).toBeVisible();
    }
    const todo = page.getByTestId("todo-card");
    await expect(todo.getByRole("group", { name: "Apertura" })).toBeVisible();
    await expect(todo.getByRole("group", { name: "Chiusura" })).toBeVisible();
    await expect(todo.getByTestId("task-row").filter({ hasText: CLEANING_TASK_BANCO })).toBeVisible();
    // Nessun linguaggio punitivo nel calendario.
    await expect(todo.getByText(/in ritardo|saltat|mancat/i)).toHaveCount(0);

    // Scadenze: il lotto demo in scadenza tra 2 giorni.
    await expect(page.getByTestId("deadline-row").filter({ hasText: "Mozzarella fior di latte" })).toContainText("tra 2 g");

    // "Quando serve" porta al registro giusto.
    await page.getByRole("button", { name: /registra: cotture/i }).click();
    await expect(page.getByText("Temperatura al cuore dei prodotti cotti.")).toBeVisible();
    await page.getByRole("button", { name: "Torna indietro" }).click();

    // Una riga di temperatura apre il registro temperature.
    await todo.getByRole("group", { name: "Chiusura" }).getByTestId("task-row").filter({ hasText: /temperature/i }).click();
    await expect(page.getByText("Registro temperature")).toBeVisible();
  });

  test("su telefono: una colonna, sezioni in fondo, nessuno scorrimento laterale", async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 851 });
    await page.goto("/");
    await staffLogin(page, TEST_OPERATOR);
    await expect(page.getByTestId("todo-card")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("navigation", { name: "Sezioni" })).toHaveCount(1);
    const overflow = await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const box = await page.getByTestId("task-row").first().boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(48);
  });
});

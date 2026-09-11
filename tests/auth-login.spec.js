import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_NO_ROLE } from "./test-env";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("mostra il form di accesso", async ({ page }) => {
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await expect(page.locator('input[type="password"]')).toBeVisible();
  await expect(page.getByRole("button", { name: /accedi/i })).toBeVisible();
});

test("rifiuta credenziali non valide", async ({ page }) => {
  await staffLogin(page, { email: "nonexistent-user@example.com", password: "wrong-password" });
  await expect(page.getByText(/non corrett|non riuscito/i)).toBeVisible({ timeout: 10_000 });
});

test("account autenticato senza ruolo vede il messaggio dedicato", async ({ page }) => {
  await staffLogin(page, TEST_NO_ROLE);
  await expect(page.getByText(/account senza ruolo/i)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("button", { name: /esci/i })).toBeVisible();
});

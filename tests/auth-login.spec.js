import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_NO_ROLE, TEST_USERNAME, TEST_CASSA } from "./test-env";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("mostra il form di accesso", async ({ page }) => {
  await expect(page.getByLabel("Nome utente o email")).toBeVisible();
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

// L'account della cassa del menù legge i registri per lo scontrino dello
// stato HACCP, ma nell'app HACCP non entra.
test("l'account della cassa (sola lettura) non entra nell'app", async ({ page }) => {
  await staffLogin(page, TEST_CASSA);
  await expect(page.getByText(/accesso non consentito/i)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("navigation", { name: "Sezioni" })).toHaveCount(0);
});

// Accesso unificato con il menù: stessi account, si entra con il nome utente
// del menù (che sta per nome@staff.masseria.local, src/staff/staffUsername.js).
test("si entra con il nome utente del menù, senza scrivere l'email", async ({ page }) => {
  await staffLogin(page, { email: TEST_USERNAME.username, password: TEST_USERNAME.password });
  await expect(page.getByRole("navigation", { name: "Sezioni" })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/non corrett|non riuscito/i)).toHaveCount(0);
});

test("con un nome utente sbagliato l'errore parla di nome utente", async ({ page }) => {
  await staffLogin(page, { email: "nessuno", password: "wrong-password" });
  await expect(page.getByText("Nome utente o password non corretti.")).toBeVisible({ timeout: 10_000 });
});

test("arrivando dal menù (?utente=) il nome utente è già scritto e si mette solo la password", async ({ page }) => {
  await page.goto(`/?utente=${TEST_USERNAME.username}`);
  await expect(page.getByLabel("Nome utente o email")).toHaveValue(TEST_USERNAME.username);
  await expect(page.getByLabel("Password")).toBeFocused();
  await page.getByLabel("Password").fill(TEST_USERNAME.password);
  await page.getByRole("button", { name: /accedi/i }).click();
  await expect(page.getByRole("navigation", { name: "Sezioni" })).toBeVisible({ timeout: 10_000 });
});

import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_OPERATOR, TEST_ADMIN } from "./test-env";

// Su telefono l'HACCP ha lo stesso schema dell'area staff del menù
// (PhoneShell in app/Navigation.jsx, PhoneTopBar in ui/shared.jsx): barra in
// alto con titolo, chi è collegato, "Sala" (torna al menù) ed "Esci";
// sezioni nella barra in basso. Su computer "Vai alla sala" è nella barra
// laterale. Il passaggio al menù avviene nella stessa scheda.
const MENU_STAFF_URL = "https://menu.masseria-della-piana.it/?area=staff";
const PHONE = { width: 393, height: 851 };

test.describe("Telefono: barre come nel menù", () => {
  test.use({ viewport: PHONE });

  test("barra in alto con 'Sala' ed 'Esci', barra in basso con le sezioni", async ({ page }, testInfo) => {
    await page.goto("/");
    await staffLogin(page, TEST_OPERATOR);
    const top = page.getByTestId("phone-top-bar");
    await expect(top).toBeVisible({ timeout: 10_000 });
    await expect(top).toContainText("Home");
    await expect(top).toContainText("Operatore di test · Operatore");
    const sala = top.getByRole("link", { name: "Sala" });
    await expect(sala).toHaveAttribute("href", MENU_STAFF_URL);
    await expect(sala).not.toHaveAttribute("target", "_blank");
    await expect(top.getByRole("button", { name: "Esci" })).toBeVisible();

    const bar = page.getByRole("navigation", { name: "Barra in basso" });
    for (const name of ["Home", "Temperature", "Pulizie", "Lotti", "Profilo"]) {
      await expect(bar.getByRole("button", { name, exact: true })).toBeVisible();
    }
    await expect(bar.getByRole("button", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/haccp-phone-home.png` });

    await bar.getByRole("button", { name: "Pulizie", exact: true }).click();
    await expect(top).toContainText("Piano di pulizia");
    await expect(bar.getByRole("button", { name: "Pulizie", exact: true })).toHaveAttribute("aria-current", "page");
    // Le barre restano anche dentro una sezione: "Sala" è sempre a un tocco.
    await expect(top.getByRole("link", { name: "Sala" })).toBeVisible();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/haccp-phone-pulizie.png` });

    // La barra in basso non copre il contenuto in fondo alla pagina.
    const overflow = await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    void testInfo;
  });

  test("'Esci' nella barra in alto chiude la sessione", async ({ page }) => {
    await page.goto("/");
    await staffLogin(page, TEST_OPERATOR);
    await page.getByTestId("phone-top-bar").getByRole("button", { name: "Esci" }).click();
    await expect(page.getByLabel("Nome utente o email")).toBeVisible({ timeout: 10_000 });
  });

  test("l'amministratore vede il suo ruolo nella barra in alto", async ({ page }) => {
    await page.goto("/");
    await staffLogin(page, TEST_ADMIN);
    await expect(page.getByTestId("phone-top-bar")).toContainText("Valentin · Amministratore", { timeout: 10_000 });
  });
});

test("computer: 'Vai alla sala (menù)' nella barra laterale, nella stessa scheda", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await staffLogin(page, TEST_OPERATOR);
  const link = page.getByRole("link", { name: "Vai alla sala (menù)" });
  await expect(link).toBeVisible({ timeout: 10_000 });
  await expect(link).toHaveAttribute("href", MENU_STAFF_URL);
  await expect(link).not.toHaveAttribute("target", "_blank");
  await expect(page.getByTestId("phone-top-bar")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Barra in basso" })).toHaveCount(0);
});

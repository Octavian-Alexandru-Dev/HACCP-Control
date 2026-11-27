import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_ADMIN } from "./test-env";
import { resetBranding } from "./firestore-cleanup";
import { logoPng } from "./helpers/png";

// Logo del locale: predefinito ovunque, sostituibile dall'admin
// (settings/branding, salvato nel database), presente nella barra
// laterale, nell'accesso e nell'intestazione del report PDF.
test.describe.configure({ mode: "serial", timeout: 45_000 });

test.describe("Logo del locale", () => {
  test.afterEach(async () => { await resetBranding(); });

  test("logo predefinito nell'accesso, nell'app e nel report", async ({ page, context }) => {
    await page.goto("/");
    await expect(page.getByTestId("company-logo").first()).toHaveAttribute("src", "/logo.jpg");
    await staffLogin(page, TEST_ADMIN);
    // Il logo c'è già nella schermata di accesso: aspetta l'app vera,
    // altrimenti il cambio pagina arriva prima che il login sia salvato.
    await expect(page.getByRole("navigation", { name: "Sezioni" })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("company-logo").first()).toBeVisible();
    await page.goto("/?sezione=report");
    const popupPromise = context.waitForEvent("page");
    await page.getByRole("button", { name: /genera pdf/i }).click();
    const popup = await popupPromise;
    await expect(popup.getByTestId("report-logo")).toHaveAttribute("src", "/logo.jpg", { timeout: 10_000 });
  });

  test("l'admin carica un logo: salvato nel database, mostrato in app e nel report, poi ripristinato", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/?sezione=anagrafica");
    await staffLogin(page, TEST_ADMIN);
    const panel = page.getByRole("region", { name: "Logo del locale" });
    await panel.getByLabel("File del logo").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: logoPng() });
    await expect(panel.getByRole("status")).toHaveText(/logo salvato/i, { timeout: 10_000 });
    await expect(panel.getByTestId("logo-preview")).toHaveAttribute("src", /^data:image\/png;base64,/);
    // Barra laterale (schermo largo).
    await expect(page.getByRole("complementary").getByTestId("company-logo")).toHaveAttribute("src", /^data:image\/png/);

    await page.goto("/?sezione=report");
    const popupPromise = context.waitForEvent("page");
    await page.getByRole("button", { name: /genera pdf/i }).click();
    const popup = await popupPromise;
    await expect(popup.getByTestId("report-logo")).toHaveAttribute("src", /^data:image\/png/, { timeout: 10_000 });
    await popup.close();

    await page.goto("/?sezione=anagrafica");
    await page.getByRole("region", { name: "Logo del locale" }).getByRole("button", { name: /logo predefinito/i }).click();
    await expect(page.getByRole("region", { name: "Logo del locale" }).getByTestId("logo-preview")).toHaveAttribute("src", "/logo.jpg");
  });
});

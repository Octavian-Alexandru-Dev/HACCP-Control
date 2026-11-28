import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_OPERATOR, TEST_ADMIN, EQUIPMENT_FRIGO_CARNI } from "./test-env";
import { resetSignatureByName } from "./firestore-cleanup";
import { signaturePhoto, blankPhoto } from "./helpers/png";

// Firma salvata direttamente nel database (haccpStaff/{uid}.signatureUrl): PNG
// senza perdita, riquadro allungato 600×200, margini e sfondo tolti.
// Seriale: i test cambiano la firma dello stesso account.
test.describe.configure({ mode: "serial" });

async function previewSize(page) {
  const img = page.getByTestId("signature-preview");
  await expect(img).toHaveAttribute("src", /^data:image\/png;base64,/, { timeout: 10_000 });
  return img.evaluate(async (el) => { await el.decode(); return { w: el.naturalWidth, h: el.naturalHeight, len: el.src.length }; });
}

test.describe("Firma nel profilo", () => {
  test.afterAll(async () => { await resetSignatureByName("Operatore di test"); });

  test("firma disegnata sullo schermo: salvata come PNG 600×200", async ({ page }) => {
    await page.goto("/?sezione=profilo");
    await staffLogin(page, TEST_OPERATOR);
    await page.getByRole("button", { name: /firma sullo schermo/i }).click();
    const save = page.getByRole("button", { name: /salva firma/i });
    await expect(save).toBeDisabled();
    const pad = page.getByLabel("Riquadro per firmare");
    const box = await pad.boundingBox();
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.6);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(box.x + box.width * (0.2 + i * 0.05), box.y + box.height * (0.6 - (i % 2) * 0.25));
    await page.mouse.up();
    await save.click();
    await expect(page.getByRole("status")).toHaveText(/firma salvata/i);
    const size = await previewSize(page);
    expect(size).toMatchObject({ w: 600, h: 200 });
    // Dopo un ricaricamento la firma è ancora lì (viene dal database).
    await page.reload();
    expect(await previewSize(page)).toMatchObject({ w: 600, h: 200 });
  });

  test("foto della firma: ritagliata, sfondo trasparente, sotto il limite del database", async ({ page }) => {
    await page.goto("/?sezione=profilo");
    await staffLogin(page, TEST_OPERATOR);
    await page.getByLabel("Foto della firma").setInputFiles({ name: "firma.png", mimeType: "image/png", buffer: signaturePhoto() });
    await expect(page.getByRole("status")).toHaveText(/firma salvata/i, { timeout: 10_000 });
    const size = await previewSize(page);
    expect(size.w).toBe(600);
    expect(size.h).toBe(200);
    expect(size.len).toBeLessThan(400 * 1024);
    // Angolo in alto a sinistra trasparente: lo sfondo della carta è stato tolto.
    const alpha = await page.getByTestId("signature-preview").evaluate((el) => {
      const c = el.ownerDocument.createElement("canvas"); c.width = 600; c.height = 200;
      const ctx = c.getContext("2d"); ctx.drawImage(el, 0, 0);
      return ctx.getImageData(2, 2, 1, 1).data[3];
    });
    expect(alpha).toBe(0);
  });

  // Nel report la firma ha la misura di una firma su carta (PrintReport.jsx,
  // .hc-print-signature): ben più alta del nome stampato accanto.
  test("nel report stampato la firma è grande, non alta quanto il nome", async ({ page, browser }) => {
    await page.goto("/?sezione=temperature");
    await staffLogin(page, TEST_OPERATOR);
    await page.getByRole("button", { name: "Cucina" }).click();
    const card = page.locator(".hc-card", { hasText: EQUIPMENT_FRIGO_CARNI }).first();
    await card.getByPlaceholder("°C").fill("2.7");
    await card.getByRole("button", { name: /registra/i }).click();
    await expect(card).toContainText("2,7");

    const admin = await browser.newContext();
    const adminPage = await admin.newPage();
    await adminPage.goto("/?sezione=report");
    await staffLogin(adminPage, TEST_ADMIN);
    const popupPromise = admin.waitForEvent("page");
    await adminPage.getByRole("button", { name: /genera pdf/i }).click();
    const popup = await popupPromise;
    const sig = popup.getByRole("img", { name: "Firma di Operatore di test" }).first();
    await expect(sig).toBeVisible({ timeout: 15_000 });
    const sizes = await sig.evaluate((img) => {
      const person = img.closest(".hc-print-signoff-person");
      const name = person?.querySelector(".hc-print-reading-meta") || img.ownerDocument.querySelector(".hc-print-reading-meta");
      return { h: img.getBoundingClientRect().height, font: parseFloat(globalThis.getComputedStyle(name).fontSize) };
    });
    expect(sizes.h).toBeGreaterThanOrEqual(44);
    expect(sizes.h).toBeGreaterThan(sizes.font * 3);
    await admin.close();
  });

  test("un'immagine senza tratto viene rifiutata con un messaggio chiaro", async ({ page }) => {
    await page.goto("/?sezione=profilo");
    await staffLogin(page, TEST_OPERATOR);
    await page.getByLabel("Foto della firma").setInputFiles({ name: "bianco.png", mimeType: "image/png", buffer: blankPhoto() });
    await expect(page.getByRole("alert")).toHaveText(/non trovo una firma/i);
  });
});

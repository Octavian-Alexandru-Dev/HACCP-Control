import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_OPERATOR, EQUIPMENT_FRIGO_CARNI } from "./test-env";

// Registrazione senza connessione: la lettura si salva sul dispositivo,
// compare subito "in attesa di invio", l'app dice che è offline, e al
// ritorno della rete parte da sola e resta dopo un ricaricamento.
const RUN_ID = Math.floor(Math.random() * 1000);
const VALUE = (1 + (RUN_ID % 30) / 10).toFixed(1); // 1.0 – 3.9, nel range 0–4

test("temperatura registrata offline: salvata, segnalata e sincronizzata al ritorno della rete", async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto("/?sezione=temperature");
  await staffLogin(page, TEST_OPERATOR);
  await page.getByRole("button", { name: "Cucina" }).click();
  const card = page.locator(".hc-card", { hasText: EQUIPMENT_FRIGO_CARNI }).first();
  await expect(card.getByPlaceholder("°C")).toBeVisible({ timeout: 10_000 });

  await context.setOffline(true);
  await expect(page.getByTestId("sync-banner")).toContainText(/offline/i);

  await card.getByPlaceholder("°C").fill(VALUE);
  await card.getByRole("button", { name: /registra/i }).click();
  // Il modulo non resta bloccato: campo svuotato, lettura già in elenco.
  await expect(card.getByPlaceholder("°C")).toHaveValue("");
  const reading = card.getByText(`${VALUE.replace(".", ",")} °C`).first();
  await expect(reading).toBeVisible();
  await expect(card.getByTestId("pending-sync").first()).toBeVisible();
  await expect(page.getByTestId("sync-banner")).toContainText(/salvat[ae] sul dispositivo/i);

  await context.setOffline(false);
  await expect(page.getByTestId("sync-banner")).toContainText(/sincronizzat/i, { timeout: 45_000 });
  await expect(card.getByTestId("pending-sync")).toHaveCount(0, { timeout: 45_000 });

  // Arrivata davvero al server: si rilegge dopo un ricaricamento.
  await page.reload();
  await page.getByRole("button", { name: "Cucina" }).click();
  await expect(page.locator(".hc-card", { hasText: EQUIPMENT_FRIGO_CARNI }).first().getByText(`${VALUE.replace(".", ",")} °C`).first()).toBeVisible({ timeout: 15_000 });
});

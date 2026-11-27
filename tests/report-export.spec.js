import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_ADMIN, EQUIPMENT_FRIGO_CARNI, CLEANING_TASK_BANCO } from "./test-env";

// L'account admin può anche operare (vedi App.jsx, canOperate include il
// ruolo admin): un solo login basta per registrare una lettura, segnare una
// pulizia fatta e poi generare il report — il test resta così indipendente
// dagli altri spec file, senza contare su dati lasciati da loro.
const RUN_ID = Math.floor(Math.random() * 1000);
const VALUE = (1 + (RUN_ID % 10) / 10).toFixed(1);

test("genera un report PDF con le voci registrate nel periodo", async ({ page, context }) => {
  await page.goto("/?sezione=temperature");
  await staffLogin(page, TEST_ADMIN);
  await page.getByRole("button", { name: "Cucina" }).click();

  const temperatureCard = page.locator(".hc-card", { hasText: EQUIPMENT_FRIGO_CARNI }).first();
  await temperatureCard.getByPlaceholder("°C").fill(VALUE);
  await temperatureCard.getByRole("button", { name: /registra/i }).click();
  await expect(temperatureCard).toContainText(VALUE.replace(".", ","));

  await page.goto("/?sezione=pulizie");
  const cleaningCard = page.locator(".hc-card", { hasText: CLEANING_TASK_BANCO });
  await cleaningCard.getByRole("button", { name: /fatto/i }).click();
  await expect(cleaningCard.getByText("Admin di test")).toBeVisible({ timeout: 10_000 });

  await page.goto("/?sezione=report");
  const popupPromise = context.waitForEvent("page");
  await page.getByRole("button", { name: /genera pdf/i }).click();
  const popup = await popupPromise;
  await popup.waitForLoadState();

  await expect(popup.getByText("Report HACCP")).toBeVisible({ timeout: 10_000 });
  await expect(popup.getByText(`${VALUE.replace(".", ",")} °C`)).toBeVisible();
  // .first(): cleaning-plan.spec.js segna la stessa mansione fatta nello
  // stesso run in parallelo, quindi nel periodo può comparire più volte.
  await expect(popup.getByText(CLEANING_TASK_BANCO).first()).toBeVisible();
  await expect(popup.getByText("Admin di test").first()).toBeVisible();
});

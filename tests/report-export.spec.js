import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_ADMIN, EQUIPMENT_FRIGO_CARNI, CLEANING_TASK_BANCO } from "./test-env";
import { writeLateTemperatureLog } from "./firestore-cleanup";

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
  await expect(cleaningCard.getByText("Valentin")).toBeVisible({ timeout: 10_000 });

  await page.goto("/?sezione=report");
  const popupPromise = context.waitForEvent("page");
  await page.getByRole("button", { name: /genera pdf/i }).click();
  const popup = await popupPromise;
  await popup.waitForLoadState();

  await expect(popup.getByText("Report HACCP")).toBeVisible({ timeout: 10_000 });
  // .first(): il valore ha 10 varianti, un'esecuzione precedente sullo
  // stesso emulatore può aver lasciato la stessa lettura.
  await expect(popup.getByText(`${VALUE.replace(".", ",")} °C`).first()).toBeVisible();
  // Formato della scheda del manuale: un blocco per giorno, colonne 10/13/18/21,
  // una riga per apparecchio (nome e zona; il range non si ripete ogni giorno),
  // firma del responsabile.
  const day = popup.getByTestId("temperature-day").filter({ hasText: `${VALUE.replace(".", ",")} °C` });
  await expect(day.getByRole("columnheader")).toContainText(["Apparecchio", "Ore 10:00", "Ore 13:00", "Ore 18:00", "Ore 21:00"]);
  const row = day.getByTestId("temperature-row").filter({ hasText: EQUIPMENT_FRIGO_CARNI });
  await expect(row).toContainText("Cucina");
  await expect(row).not.toContainText("0/4 °C");
  await expect(row).toContainText(`${VALUE.replace(".", ",")} °C`);
  await expect(day.getByRole("row").filter({ hasText: "Firma del responsabile" })).toContainText("Valentin");
  // .first(): cleaning-plan.spec.js segna la stessa mansione fatta nello
  // stesso run in parallelo, quindi nel periodo può comparire più volte.
  await expect(popup.getByText(CLEANING_TASK_BANCO).first()).toBeVisible();
  await expect(popup.getByText("Valentin").first()).toBeVisible();
});

// Una lettura fatta offline e arrivata al server molto dopo: nel PDF l'ora
// è quella della rilevazione, con la dicitura "inviata …" (PrintReport.jsx,
// TimeCell). Quelle arrivate subito non hanno la dicitura.
test("report PDF: ora di rilevazione e dicitura \"inviata\" per i dati sincronizzati in ritardo", async ({ page, context }) => {
  const late = (5 + (RUN_ID % 9) / 10).toFixed(1); // fuori dai valori degli altri test
  const remove = await writeLateTemperatureLog({ equipmentId: "eq-freezer", zoneId: "zone-cucina", value: -20 - Number(late) / 10, minutesAgo: 45, userName: "Valentin" });
  try {
    await page.goto("/?sezione=report");
    await staffLogin(page, TEST_ADMIN);
    await page.getByLabel(/^zona$/i).selectOption({ label: "Cucina" });
    await page.getByLabel(/^apparecchio$/i).selectOption({ label: "Freezer" });
    const popupPromise = context.waitForEvent("page");
    await page.getByRole("button", { name: /genera pdf/i }).click();
    const popup = await popupPromise;
    const value = (-20 - Number(late) / 10).toFixed(1).replace(".", ",");
    const row = popup.getByRole("row").filter({ hasText: `${value} °C` });
    await expect(row).toBeVisible({ timeout: 10_000 });
    await expect(row).toContainText(/inviata \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/);
  } finally {
    await remove();
  }
});

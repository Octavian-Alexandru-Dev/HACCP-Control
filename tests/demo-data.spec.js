import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_ADMIN } from "./test-env";
import {
  deleteDemoTemperatureLogs, deleteDemoCleaningLogs, deleteTestEquipmentByName, deleteTestZoneByName, cleaningDaysForTask, setDemoModeByName, writeTemperatureLogAs,
} from "./firestore-cleanup";
import { CLEANING_TASK_BANCO } from "./test-env";

// Dati demo (DemoData.jsx, solo in ambiente di demo — qui l'emulatore).
// Contratto: locali e frigoriferi si gestiscono dalla schermata stessa; le
// letture generate restano SEMPRE nel range di ogni apparecchio; nei PDF
// sono indistinguibili da quelle inserite a mano; si rimuovono in blocco.
const RUN_ID = Math.floor(Math.random() * 100000);
const ZONE = `Cantina ${RUN_ID}`;
const FRIDGE = `Frigo vini ${RUN_ID}`;
const FRIDGE_RENAMED = `Frigo vini bianchi ${RUN_ID}`;

// La modalità demo sta in Impostazioni (solo admin, solo ambiente di demo):
// accesa, mostra gli strumenti dei dati demo.
async function openDemoMode(page, { login = true } = {}) {
  await page.goto("/?sezione=impostazioni");
  if (login) await staffLogin(page, TEST_ADMIN);
  const section = page.getByRole("region", { name: "Modalità demo" });
  const toggle = section.getByRole("switch", { name: "Modalità demo attiva" });
  await expect(toggle).toBeVisible({ timeout: 10_000 });
  if (!(await toggle.isChecked())) await toggle.check();
  await expect(toggle).toBeChecked();
  await expect(page.getByText(/solo per demo\/test/i)).toBeVisible({ timeout: 10_000 });
  return section;
}

async function readCount(page, prefixPattern) {
  const text = await page.locator("body").innerText();
  const match = text.match(prefixPattern);
  return match ? Number(match[1]) : 0;
}

test.describe("Dati demo (admin)", () => {
  // Seriali: la pulizia di ogni test rimuove TUTTI i dati demo, quindi due
  // test di questo file in parallelo si cancellerebbero i dati a vicenda.
  test.describe.configure({ mode: "serial" });
  test.afterEach(async () => {
    await setDemoModeByName("Valentin", false);
    await deleteDemoTemperatureLogs();
    await deleteDemoCleaningLogs();
    await deleteTestEquipmentByName(FRIDGE);
    await deleteTestEquipmentByName(FRIDGE_RENAMED);
    await deleteTestZoneByName(ZONE);
  });

  test("locale e frigo dalla schermata demo, letture sempre nel range, PDF identico a quello reale, rimozione in blocco", async ({ page, context }) => {
    test.setTimeout(60_000);
    page.on("dialog", (d) => d.accept());
    await openDemoMode(page);
    // Non è più una voce del menu laterale.
    await expect(page.getByRole("navigation", { name: "Sezioni" }).getByRole("button", { name: "Dati demo" })).toHaveCount(0);

    // 1. Nuovo locale e nuovo frigo, poi modifica del range e del nome.
    const anagrafica = page.getByRole("region", { name: "Locali e frigoriferi" });
    await anagrafica.getByPlaceholder(/nome nuova zona/i).fill(ZONE);
    await anagrafica.getByRole("button", { name: /aggiungi/i }).click();
    await expect(anagrafica.getByText(ZONE, { exact: true })).toBeVisible({ timeout: 10_000 });

    await anagrafica.getByRole("button", { name: /^nuovo$/i }).click();
    await anagrafica.getByLabel(/nome apparecchio/i).fill(FRIDGE);
    await anagrafica.getByLabel(/^zona$/i).selectOption({ label: ZONE });
    await anagrafica.getByLabel(/temperatura minima/i).fill("8");
    await anagrafica.getByLabel(/temperatura massima/i).fill("12");
    await anagrafica.getByRole("button", { name: /^salva$/i }).click();
    await expect(anagrafica.getByText(`${ZONE} · 8° / 12°C`)).toBeVisible({ timeout: 10_000 });

    await anagrafica.getByRole("button", { name: `Modifica ${FRIDGE}` }).click();
    await anagrafica.getByLabel(/nome apparecchio/i).fill(FRIDGE_RENAMED);
    await anagrafica.getByLabel(/temperatura minima/i).fill("10");
    await anagrafica.getByLabel(/temperatura massima/i).fill("14");
    await anagrafica.getByRole("button", { name: /^salva$/i }).click();
    await expect(anagrafica.getByText(`${ZONE} · 10° / 14°C`)).toBeVisible({ timeout: 10_000 });

    // 2. Solo il nuovo frigo, una settimana, nessun fuori range.
    const generation = page.getByRole("region", { name: "Generazione" });
    await generation.getByLabel(/periodo/i).selectOption({ label: "Ultimi 7 giorni" });
    const devices = generation.getByRole("group", { name: "Apparecchi da includere" });
    await expect(devices.getByRole("checkbox", { name: FRIDGE_RENAMED })).toBeChecked();
    for (const box of await devices.getByRole("checkbox").all()) {
      if ((await box.getAttribute("aria-label")) !== FRIDGE_RENAMED) await box.uncheck();
    }
    await expect(generation.getByRole("checkbox", { name: /fuori range/i })).not.toBeChecked();
    await generation.getByRole("button", { name: /genera registro temperature \(1 apparecchio\)/i }).click();
    await expect(generation.getByText(/creat[ae] \d+ lettur/i)).toBeVisible({ timeout: 15_000 });
    const created = await readCount(page, /Creat[ae]\s+(\d+)/i);
    expect(created).toBeGreaterThan(0);

    // 3. PDF filtrato sul nuovo frigo: tutte le letture generate, tutte nel
    // range 10–14 °C, "Regolare", nessuna traccia di "demo".
    await page.goto("/?sezione=report");
    await page.getByLabel(/^zona$/i).selectOption({ label: ZONE });
    await page.getByLabel(/^apparecchio$/i).selectOption({ label: FRIDGE_RENAMED });
    const popupPromise = context.waitForEvent("page");
    await page.getByRole("button", { name: /genera pdf/i }).click();
    const popup = await popupPromise;
    await expect(popup.getByText("Report HACCP")).toBeVisible({ timeout: 10_000 });
    // Formato della scheda: una riga per giorno e apparecchio, le letture
    // nelle colonne orarie (10/13/18/21).
    const fridgeRows = popup.getByTestId("temperature-row").filter({ hasText: FRIDGE_RENAMED });
    const readings = fridgeRows.getByTestId("temperature-reading");
    await expect(readings).toHaveCount(created);
    // Nessun buco: i 6 giorni passati ci sono tutti, ognuno con una lettura
    // in ciascuna delle 4 colonne (oggi solo le fasce già passate).
    const rows = await fridgeRows.all();
    expect(rows.length).toBeGreaterThanOrEqual(6);
    for (const row of rows.slice(0, 6)) {
      await expect(row.locator("td")).toHaveCount(5); // apparecchio + 4 colonne
      for (let col = 1; col <= 4; col++) await expect(row.locator("td").nth(col).getByTestId("temperature-reading")).toHaveCount(1);
    }
    const values = (await readings.allInnerTexts()).map((t) => Number(t.match(/(-?\d+,\d) °C/)[1].replace(",", ".")));
    for (const v of values) {
      expect(v).toBeGreaterThanOrEqual(10);
      expect(v).toBeLessThanOrEqual(14);
    }
    await expect(readings.filter({ hasText: /fuori range/i })).toHaveCount(0);
    await expect(popup.getByText(/demo/i)).toHaveCount(0);
    await popup.close();

    // 4. Rimozione in blocco, poi il frigo si elimina.
    await openDemoMode(page, { login: false });
    await page.getByRole("button", { name: /rimuovi tutti i dati demo/i }).click();
    await expect(page.getByText(/eliminat[oi] \d+/i)).toBeVisible({ timeout: 10_000 });
    expect(await readCount(page, /Eliminat[oi]\s+(\d+)/i)).toBe(created);

    const anagrafica2 = page.getByRole("region", { name: "Locali e frigoriferi" });
    await anagrafica2.getByRole("button", { name: `Elimina ${FRIDGE_RENAMED}` }).click();
    await expect(anagrafica2.getByText(FRIDGE_RENAMED, { exact: true })).toHaveCount(0, { timeout: 10_000 });
  });

  test("piano di pulizia demo e opzione fuori range", async ({ page }) => {
    page.on("dialog", (d) => d.accept());
    await openDemoMode(page);
    const generation = page.getByRole("region", { name: "Generazione" });
    await expect(generation).toBeVisible({ timeout: 10_000 });
    await generation.getByLabel(/periodo/i).selectOption({ label: "Ultimi 7 giorni" });
    await generation.getByRole("button", { name: /genera piano di pulizia/i }).click();
    await expect(generation.getByText(/creat[oi] \d+ completament|già completo/i)).toBeVisible({ timeout: 10_000 });
    // Mansione giornaliera: fatta in ognuno dei 6 giorni passati, nessuno saltato.
    const days = await cleaningDaysForTask(CLEANING_TASK_BANCO, 6);
    expect(days).toHaveLength(6);
    await generation.getByRole("checkbox", { name: /fuori range/i }).check();
    await expect(generation.getByRole("checkbox", { name: /fuori range/i })).toBeChecked();
  });

  test("spenta nasconde gli strumenti; accesa lascia correggere anche le letture altrui e vecchie", async ({ page }) => {
    const remove = await writeTemperatureLogAs({ authorName: "Operatore di test", equipmentId: "eq-frigo-bar", zoneId: "zone-bar", value: 5.5, minutesAgo: 30 });
    try {
      const section = await openDemoMode(page);
      await section.getByRole("switch", { name: "Modalità demo attiva" }).uncheck();
      await expect(page.getByText(/solo per demo\/test/i)).toHaveCount(0);
      await section.getByRole("switch", { name: "Modalità demo attiva" }).check();
      await expect(page.getByText(/solo per demo\/test/i)).toBeVisible();

      await page.getByRole("navigation", { name: "Sezioni" }).getByRole("button", { name: "Temperature frigo", exact: true }).click();
      await page.getByRole("button", { name: "Bar", exact: true }).click();
      const line = page.getByTestId("reading-line").filter({ hasText: "5,5 °C" }).filter({ hasText: "Operatore di test" });
      await line.getByRole("button", { name: "Correggi la lettura 5,5 °C" }).click();
      await page.getByLabel("Valore corretto").fill("5,6");
      await page.getByRole("button", { name: "Salva correzione" }).click();
      await expect(page.getByTestId("reading-line").filter({ hasText: "5,6 °C" }).getByTestId("reading-corrected")).toContainText("Corretta da Valentin");
    } finally {
      await remove();
    }
  });
});

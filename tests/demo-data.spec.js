import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_ADMIN } from "./test-env";
import { deleteDemoTemperatureLogs, deleteDemoCleaningLogs } from "./firestore-cleanup";

// I messaggi di risultato (DemoData.jsx) hanno forma "Creata 1 lettura." /
// "Create 12 letture (3 già presenti, non duplicate)." per le temperature,
// "Creato 1 completamento." / "Creati 4 completamenti." per le pulizie, ed
// "Eliminati N record demo." per la rimozione — si legge solo il numero,
// il resto del testo può cambiare senza rompere il test.
async function readCount(page, prefixPattern) {
  const text = await page.locator("body").innerText();
  const match = text.match(prefixPattern);
  return match ? Number(match[1]) : 0;
}

test.describe("Dati demo (admin)", () => {
  test.afterEach(async () => {
    // Filet net: il test rimuove già i dati demo via UI, ma se un'asserzione
    // fallisce prima di arrivare a quel passo questo evita residui tra run.
    await deleteDemoTemperatureLogs();
    await deleteDemoCleaningLogs();
  });

  test("genera registro temperature e piano di pulizia demo, poi li rimuove tutti", async ({ page }) => {
    await page.goto("/?sezione=demo");
    await staffLogin(page, TEST_ADMIN);

    await expect(page.getByText(/solo per demo\/test/i)).toBeVisible({ timeout: 10_000 });

    // Una settimana intera invece di "Oggi": garantisce voci generate a
    // prescindere dall'ora in cui gira il test (le fasce orarie di oggi
    // potrebbero non essere ancora "passate" — vedi demoData.js).
    await page.getByLabel(/periodo/i).selectOption({ label: "Ultimi 7 giorni" });

    await page.getByRole("button", { name: /genera registro temperature/i }).click();
    await expect(page.getByText(/creat[ae]? \d+|già completo/i).first()).toBeVisible({ timeout: 10_000 });
    const createdTemperature = await readCount(page, /Creat[ae]\s+(\d+)/i);
    expect(createdTemperature).toBeGreaterThan(0);

    await page.getByRole("button", { name: /genera piano di pulizia/i }).click();
    await expect(page.getByText(/creat[oi]? \d+|già completo/i).first()).toBeVisible({ timeout: 10_000 });
    const createdCleaning = await readCount(page, /Creat[oi]\s+(\d+)/i);
    expect(createdCleaning).toBeGreaterThan(0);

    await page.getByRole("button", { name: /rimuovi tutti i dati demo/i }).click();
    await expect(page.getByText(/eliminat[oi] \d+/i)).toBeVisible({ timeout: 10_000 });
    const deleted = await readCount(page, /Eliminat[oi]\s+(\d+)/i);

    // Ogni voce con source: "demo" è stata creata da questo test (nessun'altra
    // spec scrive quel valore): la rimozione in blocco deve toglierle tutte.
    expect(deleted).toBe(createdTemperature + createdCleaning);
  });
});

import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_OPERATOR, ZONE_CUCINA, EQUIPMENT_FRIGO_CARNI } from "./test-env";
import { writeTemperatureLogAs } from "./firestore-cleanup";

// Valori distinti per test, per non essere confusi con letture di un altro
// test in esecuzione in parallelo sullo stesso apparecchio seed (fullyParallel: true).
const RUN_ID = Math.floor(Math.random() * 1000);
// Un solo decimale: formatTemperature (src/shared.jsx) arrotonda sempre a
// una cifra decimale, quindi il valore generato deve già averne una sola
// perché l'assert sul testo visualizzato coincida esattamente.
const IN_RANGE_VALUE = (2 + (RUN_ID % 10) / 10).toFixed(1); // resta dentro 0/4°C
const OUT_OF_RANGE_VALUE = "12";
const CORRECTIVE_NOTE = `Nota di test ${RUN_ID}`;

test.describe("Registro temperature", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/?sezione=temperature");
    await staffLogin(page, TEST_OPERATOR);
    await expect(page.getByRole("button", { name: ZONE_CUCINA })).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: ZONE_CUCINA }).click();
  });

  test("le fasce sono le colonne del report e la lettura resta nella fascia scelta", async ({ page }) => {
    const slots = page.getByRole("group", { name: "Fascia oraria" });
    await expect(slots.getByRole("button")).toHaveText(["Ore 10:00", "Ore 13:00", "Ore 18:00", "Ore 21:00"]);
    await expect(slots.getByRole("button", { pressed: true })).toHaveCount(1);
    // Scelta una fascia diversa da quella proposta, la lettura compare lì
    // e non nelle altre.
    const proposed = await slots.getByRole("button", { pressed: true }).innerText();
    const other = proposed === "Ore 21:00" ? "Ore 10:00" : "Ore 21:00";
    await slots.getByRole("button", { name: other }).click();
    await expect(slots.getByRole("button", { name: other })).toHaveAttribute("aria-pressed", "true");
    const value = (0.1 + (RUN_ID % 9) / 10).toFixed(1); // 0,1 … 0,9: nessun altro test li usa su questo frigo
    const card = page.locator(".hc-card", { hasText: EQUIPMENT_FRIGO_CARNI }).first();
    await card.getByPlaceholder("°C").fill(value);
    await card.getByRole("button", { name: /registra/i }).click();
    await expect(card).toContainText(value.replace(".", ","));
    await slots.getByRole("button", { name: proposed }).click();
    await expect(card).not.toContainText(`${value.replace(".", ",")} °C ·`);
  });

  test("registra un valore in range senza chiedere una nota", async ({ page }) => {
    const card = page.locator(".hc-card", { hasText: EQUIPMENT_FRIGO_CARNI }).first();
    await card.getByPlaceholder("°C").fill(IN_RANGE_VALUE);
    await card.getByRole("button", { name: /registra/i }).click();

    await expect(card.getByText(/fuori range/i)).toHaveCount(0);
    await expect(card).toContainText(IN_RANGE_VALUE.replace(".", ","));
  });

  test("blocca il salvataggio di un valore fuori range finché manca la nota, poi lo registra insieme alla nota", async ({ page }) => {
    const card = page.locator(".hc-card", { hasText: EQUIPMENT_FRIGO_CARNI }).first();
    await card.getByPlaceholder("°C").fill(OUT_OF_RANGE_VALUE);

    await expect(card.getByText(/descrivi l'azione correttiva/i)).toBeVisible();
    const saveButton = card.getByRole("button", { name: /registra/i });
    await expect(saveButton).toBeDisabled();

    await card.getByPlaceholder(/prodotto spostato/i).fill(CORRECTIVE_NOTE);
    await expect(saveButton).toBeEnabled();
    await saveButton.click();

    await expect(card).toContainText(`${OUT_OF_RANGE_VALUE},0 °C`);
    await expect(card).toContainText(CORRECTIVE_NOTE);
  });

  // Elemento probatorio: la lettura è firmata da chi è collegato e si
  // corregge solo dall'autore entro 15 minuti; la correzione resta scritta.
  test.describe("Correzione entro 15 minuti", () => {
    const BAR = "Frigo bar"; // range 2/6 °C, usato solo da questi test
    const d = RUN_ID % 10;
    const mine = `5,${d}`; const fixed = `4,${d}`;
    const byOther = `2,${d}`; const old = `3,${d}`;
    let cleanups = [];
    test.afterEach(async () => { await Promise.all(cleanups.map((f) => f())); cleanups = []; });

    test("la propria lettura si corregge e resta la traccia; quelle altrui o vecchie no", async ({ page }) => {
      cleanups.push(await writeTemperatureLogAs({ authorName: "Valentin", equipmentId: "eq-frigo-bar", zoneId: "zone-bar", value: Number(byOther.replace(",", ".")) }));
      cleanups.push(await writeTemperatureLogAs({ authorName: "Operatore di test", equipmentId: "eq-frigo-bar", zoneId: "zone-bar", value: Number(old.replace(",", ".")), minutesAgo: 20 }));
      await page.getByRole("button", { name: "Bar", exact: true }).click();
      const card = page.locator(".hc-card", { hasText: BAR }).first();
      await card.getByPlaceholder("°C").fill(mine);
      await card.getByRole("button", { name: /registra/i }).click();

      const line = card.getByTestId("reading-line").filter({ hasText: `${mine} °C` });
      await line.getByRole("button", { name: `Correggi la lettura ${mine} °C` }).click();
      await card.getByLabel("Valore corretto").fill(fixed);
      await card.getByRole("button", { name: "Salva correzione" }).click();
      const corrected = card.getByTestId("reading-line").filter({ hasText: `${fixed} °C` });
      await expect(corrected.getByTestId("reading-corrected")).toContainText("Corretta da Operatore di test");
      await expect(corrected.getByTestId("reading-corrected")).toContainText(`prima: ${mine} °C`);

      // Lettura di un altro e lettura propria di 20 minuti fa: niente "Correggi".
      const other = card.getByTestId("reading-line").filter({ hasText: `${byOther} °C` });
      const stale = card.getByTestId("reading-line").filter({ hasText: `${old} °C` });
      await expect(other).toContainText("Valentin");
      await expect(stale).toBeVisible();
      await expect(other.getByRole("button", { name: /correggi/i })).toHaveCount(0);
      await expect(stale.getByRole("button", { name: /correggi/i })).toHaveCount(0);
    });
  });
});

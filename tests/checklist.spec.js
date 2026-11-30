import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_OPERATOR, TEST_ADMIN } from "./test-env";
import { deleteTestRegisterEntriesByType, countRegisterEntriesByType } from "./firestore-cleanup";

// Check-list inizio lavoro (scheda del manuale) come percorso guidato:
// una domanda per volta, anomalia → azione correttiva obbligatoria,
// riepilogo, registrazione; nel PDF la griglia della settimana.
// Seriale: i test leggono e cancellano le voci dello stesso registro.
test.describe.configure({ mode: "serial" });

async function answerAll(page, answers) {
  for (const [i, a] of answers.entries()) {
    const q = page.getByTestId("checklist-question");
    await expect(page.getByText(`Domanda ${i + 1} di 12`)).toBeVisible();
    await q.getByRole("button", { name: a.yes ? "Sì" : "No", exact: true }).click();
    if (a.action) {
      const group = q.getByRole("group", { name: "Azione correttiva" });
      await expect(group.getByRole("button", { name: "Avanti" })).toBeDisabled();
      await group.getByLabel(a.action).check();
      await group.getByRole("button", { name: "Avanti" }).click();
    }
  }
}

// Le 12 domande della scheda (§ 8.6.1), in ordine: "rifiuti" e "ferite"
// sono regolari con No, le altre con Sì.
const REGULAR = [true, false, true, true, true, true, true, true, true, false, true, true].map((yes) => ({ yes }));

test.describe("Check-list inizio lavoro", () => {
  test.afterAll(async () => { await deleteTestRegisterEntriesByType("inizio-lavoro"); });

  test("tutto regolare: si risponde domanda per domanda e si registra", async ({ page }) => {
    await page.goto("/?sezione=registro&registro=inizio-lavoro");
    await staffLogin(page, TEST_OPERATOR);
    await answerAll(page, REGULAR);
    const summary = page.getByTestId("checklist-summary");
    await expect(summary.getByText("Da rispondere")).toHaveCount(0);
    await summary.getByRole("button", { name: /registra check-list/i }).click();
    await expect(page.getByRole("status").filter({ hasText: /check-list registrata/i })).toBeVisible();
    await expect(page.getByTestId("register-entry").first()).toContainText("Tutto regolare");
    await expect(page.getByTestId("register-entry").first()).toContainText("Conforme");
    // Scrittura non attesa dall'app (offline): aspettala dal server prima di
    // chiudere il browser, il test successivo ne conta due.
    await expect.poll(() => countRegisterEntriesByType("inizio-lavoro"), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
  });

  test("anomalia: senza azione correttiva non si va avanti; la voce è non conforme con l'azione scelta", async ({ page }) => {
    await page.goto("/?sezione=registro&registro=inizio-lavoro");
    await staffLogin(page, TEST_OPERATOR);
    const answers = [...REGULAR];
    answers[8] = { yes: false, action: "2. Lavare e asciugare le mani" }; // "Le mani sono state lavate?" → No (attrezzature inserita al 3° posto)
    await answerAll(page, answers);
    const summary = page.getByTestId("checklist-summary");
    await expect(summary).toContainText("Azione: Lavare e asciugare le mani");
    // Si può tornare su una domanda dal riepilogo: risposta data, si torna al riepilogo.
    await summary.getByRole("button", { name: /i locali sono puliti/i }).click();
    await expect(page.getByText("Domanda 1 di 12")).toBeVisible();
    await page.getByRole("button", { name: "Sì", exact: true }).click();
    await expect(page.getByTestId("checklist-summary")).toBeVisible();
    await page.getByRole("button", { name: /registra check-list/i }).click();
    const entry = page.getByTestId("register-entry").first();
    await expect(entry).toContainText("1 anomalia");
    await expect(entry).toContainText("Non conforme");
    await expect(entry).toContainText("Mani lavate → Lavare e asciugare le mani");
    // La scrittura non è attesa dall'app (funziona offline): prima di
    // chiudere il browser si aspetta che sia arrivata al server.
    await expect.poll(() => countRegisterEntriesByType("inizio-lavoro"), { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  });

  test("report PDF: griglia della settimana con anomalie, azioni e firma del rilevatore", async ({ page, context }) => {
    await page.goto("/?sezione=report");
    await staffLogin(page, TEST_ADMIN);
    const popupPromise = context.waitForEvent("page");
    await page.getByRole("button", { name: /genera pdf/i }).click();
    const popup = await popupPromise;
    const week = popup.getByTestId("checklist-week").last();
    await expect(week).toContainText(/Settimana dal \d{2}\/\d{2}\/\d{4} al/, { timeout: 10_000 });
    await expect(week.getByRole("row").filter({ hasText: "Le mani sono state lavate?" })).toContainText("AC 2");
    await expect(week.getByRole("row").filter({ hasText: "Data e firma del rilevatore" })).toContainText("Operatore di test");
  });
});

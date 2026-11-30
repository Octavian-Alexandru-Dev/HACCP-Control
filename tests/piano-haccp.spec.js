import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_ADMIN } from "./test-env";
import {
  deleteTestZoneByName, deleteTestEquipmentByName, deleteTestCleaningTaskByName, deleteTestSupplierByName,
  deleteTestRegisterEntriesByType, deleteTestRegisterEntriesByProduct, createTestEquipment,
} from "./firestore-cleanup";

// Piano HACCP da manuale (plan.js, schedule.js, Dashboard.jsx, PlanView.jsx).
// Gira nel progetto Playwright "piano", da solo e dopo tutti gli altri
// spec: importare un piano cambia stato globale (calendario, moduli).
const RUN_ID = Math.floor(Math.random() * 100000);
const ZONE = `Laboratorio ${RUN_ID}`;
const EQUIPMENT = `Cella test ${RUN_ID}`;
const TASK = `Pulizia piano ${RUN_ID}`;
const SUPPLIER = `Fornitore piano ${RUN_ID}`;
const CUSTOM_ID = `forno-${RUN_ID}`;
const PRODUCT = `Pane test ${RUN_ID}`;
const NEW_EQUIPMENT = `Abbattitore nuovo ${RUN_ID}`;
const ALL_BUILTIN = ["inizio-lavoro", "cotture", "abbattimento", "decongelamento", "olio", "accettazione", "manutenzione", "infestanti", "nonconformita", "formazione", "rifiuti"];

const PLAN = {
  schemaVersion: "1.0",
  establishment: { name: `Trattoria test ${RUN_ID}`, manualVersion: "Rev. 2" },
  zones: [{ id: "lab", name: ZONE }],
  equipment: [{ id: "cella", name: EQUIPMENT, zoneId: "lab", tMin: 0, tMax: 4 }],
  cleaningTasks: [{ id: "pul", name: TASK, zoneId: "lab", frequency: "giornaliera", product: "Detergente" }],
  suppliers: [{ id: "forn", name: SUPPLIER }],
  limits: { cookingCoreMin: 80 },
  ccp: [{ id: "cottura", code: "CCP9", step: "Cottura in forno", hazard: "Biologico", criticalLimit: "≥ 80 °C al cuore", correctiveAction: "Prolungare la cottura" }],
  customRegisters: [{
    id: CUSTOM_ID, label: `Forno ${RUN_ID}`, group: "quotidiani",
    fields: [{ key: "temp", label: "Temperatura forno (°C)", type: "number", required: true, min: 180 }],
  }],
  controls: [
    { id: "forno", title: `Verifica forno ${RUN_ID}`, register: CUSTOM_ID, frequency: { type: "giornaliera" }, ccpId: "cottura", instructions: "Leggere il termometro del forno prima di infornare.", manualRef: "§ 4.1" },
    { id: "pul", title: TASK, register: "pulizie", cleaningTaskId: "pul", frequency: { type: "giornaliera", moments: ["chiusura"] } },
    // Quarta lettura delle temperature (ore 18), come la scheda del manuale.
    { id: "temp-18", title: `Temperature ore 18 ${RUN_ID}`, register: "temperature", equipmentIds: ["cella"], frequency: { type: "giornaliera", moments: ["pomeriggio"] } },
    // Tutti i registri dell'app come "al bisogno": l'importazione non ne
    // nasconde nessuno, così gli altri spec non ne risentono.
    ...ALL_BUILTIN.map((r) => ({ id: `ab-${r}`, title: null, register: r, frequency: { type: "al-bisogno" } })).map((c) => ({ ...c, title: `Quando serve ${c.register}` })),
  ],
  documents: [{ id: "doc", title: `Attestato test ${RUN_ID}`, expiry: "2000-01-01" }],
};

async function uploadPlan(page, content, name = "piano.json") {
  await page.getByLabel("File del piano HACCP").setInputFiles({ name, mimeType: "application/json", buffer: Buffer.from(content) });
}

test.describe("Piano HACCP da manuale", () => {
  // In ordine: l'esportazione reimporta lo stesso piano, dopo che il test
  // dell'importazione ha controllato zone e apparecchi "nuovi".
  test.describe.configure({ mode: "serial" });
  test.afterAll(async () => {
    await deleteTestRegisterEntriesByType(CUSTOM_ID);
    await deleteTestRegisterEntriesByProduct(PRODUCT);
    await deleteTestCleaningTaskByName(TASK);
    await deleteTestEquipmentByName(EQUIPMENT);
    await deleteTestEquipmentByName(NEW_EQUIPMENT);
    await deleteTestZoneByName(ZONE);
    await deleteTestSupplierByName(SUPPLIER);
  });

  test("un file non valido elenca gli errori e non importa nulla", async ({ page }) => {
    await page.goto("/?sezione=impostazioni&scheda=piano");
    await staffLogin(page, TEST_ADMIN);
    const region = page.getByRole("region", { name: "Piano HACCP" });
    await expect(region).toBeVisible({ timeout: 10_000 });
    // Si importa solo il piano vero del locale: niente scorciatoia "piano di esempio".
    await expect(region.getByRole("button", { name: /piano di esempio/i })).toHaveCount(0);

    await uploadPlan(page, "{ non è json");
    await expect(region.getByRole("alert")).toContainText(/JSON non valido/i);

    const broken = { ...PLAN, equipment: [{ ...PLAN.equipment[0], tMin: 9, tMax: 1 }], controls: [{ ...PLAN.controls[1], cleaningTaskId: "inesistente" }] };
    await uploadPlan(page, JSON.stringify(broken));
    const alert = region.getByRole("alert");
    await expect(alert).toContainText("equipment[0]: tMin maggiore di tMax");
    await expect(alert).toContainText('controls[0].cleaningTaskId: mansione "inesistente" inesistente');
    await expect(alert).toContainText(/nulla è stato importato/i);
    await expect(region.getByTestId("plan-preview")).toHaveCount(0);
  });

  test("importazione → dashboard dal manuale → controllo eseguito → piano consultabile → rimozione", async ({ page }) => {
    // Conferme (sostituzione del piano, rimozione): sempre accettate.
    page.on("dialog", (d) => d.accept());
    await page.goto("/?sezione=impostazioni&scheda=piano");
    await staffLogin(page, TEST_ADMIN);
    const region = page.getByRole("region", { name: "Piano HACCP" });

    // 1. Anteprima, poi importazione.
    await uploadPlan(page, JSON.stringify(PLAN), "trattoria.json");
    const preview = region.getByTestId("plan-preview");
    await expect(preview).toContainText(`Trattoria test ${RUN_ID}`, { timeout: 10_000 });
    await expect(preview).toContainText("Zone: 1 (1 nuovi");
    await expect(preview).toContainText("Registri aggiuntivi del manuale: 1");
    await preview.getByRole("button", { name: /importa piano/i }).click();
    await expect(region.getByRole("status")).toContainText(/piano importato/i, { timeout: 10_000 });
    await expect(region.getByTestId("current-plan")).toContainText(`Trattoria test ${RUN_ID}`);

    // Le anagrafiche del piano esistono davvero; l'importazione non sta più in Anagrafica.
    await page.goto("/?sezione=anagrafica");
    await expect(page.getByText(EQUIPMENT, { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(SUPPLIER, { exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Piano HACCP" })).toHaveCount(0);

    // 2. Dashboard: intestazione, calendario, scadenza del documento; con il
    // manuale importato il banner "importa il manuale" non c'è.
    await page.getByRole("button", { name: "Torna indietro" }).click();
    await expect(page.getByRole("region", { name: "Importa il manuale HACCP" })).toHaveCount(0);
    await expect(page.getByTestId("plan-badge")).toContainText(`Trattoria test ${RUN_ID} · Rev. 2`, { timeout: 10_000 });
    const row = page.getByTestId("task-row").filter({ hasText: `Verifica forno ${RUN_ID}` });
    await expect(row).toContainText("Da fare");
    await expect(page.getByTestId("task-row").filter({ hasText: TASK })).toBeVisible();
    await expect(page.getByRole("group", { name: "Pomeriggio" }).getByTestId("task-row").filter({ hasText: `Temperature ore 18 ${RUN_ID}` })).toBeVisible();
    await expect(page.getByTestId("deadline-row").filter({ hasText: `Attestato test ${RUN_ID}` })).toContainText("Scaduto");

    // 3. Il controllo apre il registro del manuale con istruzioni e CCP.
    await row.click();
    const note = page.getByRole("note", { name: "Istruzioni del manuale" });
    await expect(note).toContainText("Leggere il termometro del forno");
    await expect(note).toContainText("CCP9");
    await expect(note).toContainText("§ 4.1");
    // Regola generica del registro personalizzato: sotto il minimo → non conforme.
    await page.getByLabel(/temperatura forno/i).fill("150");
    await expect(page.getByText(/temperatura forno \(°c\): sotto 180/i)).toBeVisible();
    await page.getByLabel("Azione correttiva").fill("Atteso il riscaldamento");
    await page.getByRole("button", { name: /^registra$/i }).click();
    await expect(page.getByTestId("register-entry").first()).toContainText("Non conforme", { timeout: 10_000 });

    await page.getByRole("button", { name: "Torna indietro" }).click();
    await expect(page.getByTestId("task-row").filter({ hasText: `Verifica forno ${RUN_ID}` })).toContainText("Fatto", { timeout: 10_000 });

    // 4. I limiti del manuale sostituiscono quelli predefiniti (cottura 80 °C).
    await page.getByRole("button", { name: "Registra: Quando serve cotture" }).click();
    await page.getByLabel(/^prodotto/i).fill(PRODUCT);
    await page.getByLabel(/temperatura al cuore/i).fill("78");
    await expect(page.getByText(/sotto i 80 °C/)).toBeVisible();
    await page.getByRole("button", { name: "Torna indietro" }).click();

    // 5. Piano consultabile da tutti.
    await page.getByRole("button", { name: "Piano HACCP", exact: true }).click();
    await expect(page.getByRole("table", { name: "CCP" })).toContainText("Cottura in forno");
    await expect(page.getByRole("table", { name: "Controlli" })).toContainText(`Verifica forno ${RUN_ID}`);
    await expect(page.getByRole("table", { name: "Controlli" }).getByRole("row").filter({ hasText: `Temperature ore 18 ${RUN_ID}` })).toContainText("pomeriggio");
    await expect(page.getByRole("table", { name: "Limiti" })).toContainText("80 °C");
    await expect(page.getByRole("table", { name: "Registri del manuale" })).toContainText("Temperatura forno (°C) < 180");

    // 6. Rimozione: la dashboard torna ai controlli di base.
    await page.goto("/?sezione=impostazioni&scheda=piano");
    await page.getByRole("region", { name: "Piano HACCP" }).getByRole("button", { name: /rimuovi piano/i }).click();
    await expect(page.getByRole("region", { name: "Piano HACCP" }).getByTestId("current-plan")).toContainText(/nessun piano/i, { timeout: 10_000 });
    await page.getByRole("button", { name: "Torna indietro" }).click();
    await expect(page.getByTestId("plan-badge")).toContainText(/controlli di base/i);
  });
  test("piano aggiornato dall'anagrafica: modifiche elencate, JSON reimportabile, allegato da stampare", async ({ page, context }) => {
    page.on("dialog", (d) => d.accept());
    await page.goto("/?sezione=impostazioni&scheda=piano");
    await staffLogin(page, TEST_ADMIN);
    const region = page.getByRole("region", { name: "Piano HACCP" });
    await uploadPlan(page, JSON.stringify(PLAN), "trattoria.json");
    await region.getByTestId("plan-preview").getByRole("button", { name: /importa piano/i }).click({ timeout: 10_000 });
    await expect(region.getByRole("status")).toContainText(/piano importato/i, { timeout: 10_000 });
    try {
      const exportRegion = region.getByRole("region", { name: "Esporta piano aggiornato" });
      // Appena importato, gli elementi del piano non risultano cambiati (il
      // resto dell'anagrafica dell'emulatore sì: è fuori dal piano di prova;
      // il caso "nessuna modifica" è in plan-export.spec.js).
      await exportRegion.getByRole("button", { name: "Prepara piano aggiornato" }).click();
      await expect(exportRegion.getByTestId("plan-export")).toContainText("Scarica il piano (JSON)", { timeout: 10_000 });
      await expect(exportRegion.getByTestId("plan-export")).not.toContainText(EQUIPMENT);
      await expect(exportRegion.getByTestId("plan-export")).not.toContainText(ZONE);

      // Un apparecchio nuovo in anagrafica (es. sostituito nel locale).
      await createTestEquipment({ name: NEW_EQUIPMENT, zoneName: ZONE, tMin: -40, tMax: 3 });
      await exportRegion.getByRole("button", { name: "Prepara piano aggiornato" }).click();
      const changes = exportRegion.getByRole("list", { name: "Modifiche" });
      await expect(changes).toContainText(`${NEW_EQUIPMENT} (-40/3 °C)`, { timeout: 10_000 });
      await expect(changes).not.toContainText(EQUIPMENT);

      // Il JSON scaricato è un piano valido: reimportandolo, l'anteprima non ha errori.
      const downloadPromise = page.waitForEvent("download");
      await exportRegion.getByRole("button", { name: "Scarica il piano (JSON)" }).click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toMatch(/^piano-haccp-trattoria-test-\d+-\d{4}-\d{2}-\d{2}\.json$/);
      const text = await (await download.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString("utf8"));
      const exported = JSON.parse(text);
      expect(exported.equipment.map((e) => e.name)).toEqual(expect.arrayContaining([EQUIPMENT, NEW_EQUIPMENT]));
      expect(exported.equipment.find((e) => e.name === EQUIPMENT).id).toBe("cella"); // id del piano conservato
      expect(exported.ccp).toEqual(PLAN.ccp);
      expect(exported.notes).toContain(`${NEW_EQUIPMENT} (-40/3 °C)`);
      await uploadPlan(page, text, download.suggestedFilename());
      const preview = region.getByTestId("plan-preview");
      await expect(preview).toContainText(/Apparecchiature: (\d+) \(0 nuovi, \1 già presenti aggiornati\)/, { timeout: 10_000 });
      await expect(region.getByRole("alert")).toHaveCount(0);
      await preview.getByRole("button", { name: "Annulla" }).click();

      // Allegato da stampare, con le modifiche e lo spazio per la firma.
      const popupPromise = context.waitForEvent("page");
      await exportRegion.getByRole("button", { name: "Stampa l'allegato" }).click();
      const popup = await popupPromise;
      const sheet = popup.getByTestId("plan-print");
      await expect(sheet).toContainText(`Piano HACCP aggiornato — Trattoria test ${RUN_ID}`, { timeout: 10_000 });
      await expect(sheet).toContainText(`${NEW_EQUIPMENT} (-40/3 °C)`);
      await expect(sheet.getByRole("cell", { name: NEW_EQUIPMENT, exact: true })).toBeVisible();
      await expect(sheet).toContainText("Firma del responsabile HACCP");
      await popup.close();
    } finally {
      await page.goto("/?sezione=impostazioni&scheda=piano");
      await page.getByRole("region", { name: "Piano HACCP" }).getByRole("button", { name: "Rimuovi piano" }).click({ timeout: 10_000 });
      await expect(page.getByRole("region", { name: "Piano HACCP" }).getByTestId("current-plan")).toContainText("Nessun piano in uso", { timeout: 10_000 });
    }
  });
});

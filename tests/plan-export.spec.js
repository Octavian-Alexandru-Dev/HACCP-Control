import { test, expect } from "@playwright/test";
import { buildUpdatedPlan, slugify, planFileName } from "../src/core/planExport.js";

// Piano aggiornato dall'anagrafica (core/planExport.js), logica pura: stesso
// formato dell'importazione, id del piano conservati, modifiche elencate,
// controlli ripuliti dai riferimenti spariti. La validazione vera (schema)
// la fa la reimportazione in piano-haccp.spec.js.
const TODAY = new Date(2026, 10, 30);

const planDoc = {
  plan: {
    schemaVersion: "1.0",
    establishment: { name: "Masseria di prova", manualVersion: "Rev. 1", manualDate: "2025-12-19" },
    zones: [{ id: "cucina", name: "Cucina" }, { id: "bar", name: "Bar" }],
    equipment: [
      { id: "frigo-carni", name: "Frigo carni", zoneId: "cucina", kind: "frigorifero", tMin: 0, tMax: 4 },
      { id: "freezer", name: "Freezer", zoneId: "cucina", kind: "congelatore", tMin: -22, tMax: -18 },
      { id: "frigo-bar", name: "Frigo bar", zoneId: "bar", tMin: 2, tMax: 6 },
    ],
    cleaningTasks: [{ id: "cappa", name: "Pulizia cappa", zoneId: "cucina", frequency: "settimanale" }],
    limits: { cookingCoreMin: 75 },
    ccp: [{ id: "cottura", code: "CCP1", step: "Cottura", hazard: "Biologico", criticalLimit: "75 °C", correctiveAction: "Prolungare" }],
    controls: [
      { id: "temp", title: "Temperature frigo", register: "temperature", equipmentIds: ["frigo-carni", "freezer"], frequency: { type: "giornaliera", moments: ["apertura"] } },
      { id: "temp-bar", title: "Temperatura bar", register: "temperature", equipmentIds: ["frigo-bar"], frequency: { type: "giornaliera" } },
      { id: "cappa", title: "Pulizia cappa", register: "pulizie", cleaningTaskId: "cappa", frequency: { type: "settimanale" } },
    ],
    documents: [{ id: "attestato", title: "Attestato HACCP", expiry: "2027-01-01" }],
    notes: "Dal manuale.",
  },
  maps: { zones: { cucina: "z1", bar: "z2" }, equipment: { "frigo-carni": "e1", freezer: "e2", "frigo-bar": "e3" }, cleaningTasks: { cappa: "t1" } },
};

// Anagrafica di oggi: frigo carni con limite cambiato, freezer sostituito da
// uno nuovo (senza planId), frigo bar dismesso, una pulizia nuova.
const anagrafica = {
  zones: [{ id: "z1", name: "Cucina", order: 0, planId: "cucina" }, { id: "z2", name: "Bar", order: 1, planId: "bar" }],
  equipment: [
    { id: "e1", name: "Frigo carni", zoneId: "z1", kind: "frigorifero", tMin: 0, tMax: 3, planId: "frigo-carni" },
    { id: "e2", name: "Freezer", zoneId: "z1", kind: "congelatore", tMin: -22, tMax: -18, planId: "freezer", active: false },
    { id: "e4", name: "Abbattitore Irinox", zoneId: "z1", kind: "abbattitore", tMin: -40, tMax: 3 },
    { id: "e3", name: "Frigo bar", zoneId: "z2", tMin: 2, tMax: 6, planId: "frigo-bar", active: false },
  ],
  cleaningTasks: [
    { id: "t1", name: "Pulizia cappa", zoneId: "z1", frequency: "settimanale", planId: "cappa" },
    { id: "t2", name: "Sanificazione banco", zoneId: "z1", frequency: "giornaliera", product: "Sanificante" },
  ],
};

test.describe("Piano aggiornato dall'anagrafica: logica", () => {
  test("stesso formato, id conservati, nuovi id dal nome, solo ciò che è attivo", () => {
    const { plan } = buildUpdatedPlan({ planDoc, ...anagrafica, today: TODAY });
    expect(plan.schemaVersion).toBe("1.0");
    expect(plan.establishment).toEqual(planDoc.plan.establishment);
    expect(plan.zones).toEqual([{ id: "cucina", name: "Cucina" }, { id: "bar", name: "Bar" }]);
    expect(plan.equipment).toEqual([
      { id: "frigo-carni", name: "Frigo carni", zoneId: "cucina", kind: "frigorifero", tMin: 0, tMax: 3 },
      { id: "abbattitore-irinox", name: "Abbattitore Irinox", zoneId: "cucina", kind: "abbattitore", tMin: -40, tMax: 3 },
    ]);
    expect(plan.cleaningTasks.map((t) => t.id)).toEqual(["cappa", "sanificazione-banco"]);
    // Il resto del manuale resta quello importato.
    expect(plan.limits).toEqual(planDoc.plan.limits);
    expect(plan.ccp).toEqual(planDoc.plan.ccp);
    expect(plan.documents).toEqual(planDoc.plan.documents);
  });

  test("controlli ripuliti: apparecchio tolto dalla lista, controllo senza più apparecchi tolto", () => {
    const { plan, changes } = buildUpdatedPlan({ planDoc, ...anagrafica, today: TODAY });
    expect(plan.controls.map((c) => c.id)).toEqual(["temp", "cappa"]);
    expect(plan.controls[0].equipmentIds).toEqual(["frigo-carni"]);
    expect(changes.droppedControls).toEqual(["Temperatura bar"]);
  });

  test("modifiche elencate e scritte nelle note, con la data", () => {
    const { plan, changeLines } = buildUpdatedPlan({ planDoc, ...anagrafica, today: TODAY });
    expect(changeLines).toEqual([
      "Apparecchi aggiunti: Abbattitore Irinox (-40/3 °C)",
      "Apparecchi tolti: Freezer; Frigo bar",
      'Apparecchio modificato "Frigo carni": max °C 4 → 3',
      "Pulizie aggiunte: Sanificazione banco",
      "Controlli tolti (riferimenti non più in anagrafica): Temperatura bar",
    ]);
    expect(plan.notes).toContain("Dal manuale.");
    expect(plan.notes).toContain("Aggiornato dall'anagrafica dell'app il 30/11/2026.");
    expect(plan.notes).toContain("Apparecchi tolti: Freezer; Frigo bar");
  });

  test("nessuna modifica: lo dice", () => {
    const same = {
      zones: anagrafica.zones,
      equipment: planDoc.plan.equipment.map((e, i) => ({ id: `e${i + 1}`, ...e, zoneId: e.zoneId === "bar" ? "z2" : "z1", planId: e.id })),
      cleaningTasks: [{ id: "t1", name: "Pulizia cappa", zoneId: "z1", frequency: "settimanale", planId: "cappa" }],
    };
    const { changeLines, plan } = buildUpdatedPlan({ planDoc, ...same, today: TODAY });
    expect(changeLines).toEqual([]);
    expect(plan.notes).toContain("Nessuna modifica rispetto al piano importato.");
    expect(plan.controls).toHaveLength(3);
  });

  test("senza piano importato: controlli di base dall'anagrafica", () => {
    const { plan } = buildUpdatedPlan({ planDoc: null, ...anagrafica, establishmentName: "Masseria", today: TODAY });
    expect(plan.establishment).toEqual({ name: "Masseria" });
    expect(plan.controls.map((c) => c.register)).toEqual(expect.arrayContaining(["temperature", "inizio-lavoro", "pulizie"]));
    const cleaning = plan.controls.filter((c) => c.register === "pulizie");
    expect(cleaning.map((c) => c.cleaningTaskId).sort()).toEqual(["cappa", "sanificazione-banco"]); // planId conservato, poi dal nome
    for (const c of plan.controls) expect(c.title).toBeTruthy();
    expect(plan.ccp).toBeUndefined();
  });

  test("nomi dei file e id senza accenti né spazi", () => {
    expect(slugify("Cella frigo n° 2 – più fredda")).toBe("cella-frigo-n-2-piu-fredda");
    expect(planFileName({ establishment: { name: "Masseria della Piana" } }, TODAY)).toBe("piano-haccp-masseria-della-piana-2026-11-30.json");
  });
});

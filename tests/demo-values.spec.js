import { test, expect } from "@playwright/test";
import { registerById, customRegisterFromPlan, mergeLimits } from "../src/core/registers.js";
import { demoEntry, demoRate, demoSchedule, DEMO_BUILTIN_REGISTERS } from "../src/features/demo/demoValues.js";

// Valori dei dati demo per i registri a modulo (demoValues.js): una voce
// "regolare" deve esserlo per la stessa regola dell'app, con i limiti del
// piano in uso; una non conforme deve avere i suoi motivi e un'azione.
const LIMITS = mergeLimits({ cookingCoreMin: 74, chillPositiveEndMax: 10, chillPositiveMinutesMax: 120 });
const LAVASTOVIGLIE = customRegisterFromPlan({
  id: "lavastoviglie", label: "Lavastoviglie",
  fields: [
    { key: "rinseTemp", label: "Risciacquo", type: "number", required: true, min: 85, max: 90 },
    { key: "nozzlesClean", label: "Ugelli puliti", type: "checkbox", mustBe: true },
  ],
});
const GLUTINE = customRegisterFromPlan({
  id: "senza-glutine", label: "Senza glutine",
  fields: [
    { key: "dish", label: "Piatto", type: "select", required: true, options: [{ id: "pasta", label: "Pasta" }] },
    { key: "toolsOk", label: "Utensili dedicati", type: "checkbox", mustBe: true },
  ],
});

test.describe("Dati demo: valori dei registri", () => {
  const registers = [...DEMO_BUILTIN_REGISTERS.map((id) => registerById(id)), LAVASTOVIGLIE, GLUTINE];

  test("le voci regolari passano la regola dell'app con i limiti del piano", () => {
    for (const r of registers) {
      for (let i = 0; i < 40; i++) {
        const e = demoEntry(r, { limits: LIMITS, nonConforming: false });
        expect(e.reasons, `${r.id}: ${JSON.stringify(e.values)}`).toEqual([]);
        expect(e.correctiveNote).toBe("");
      }
    }
  });

  test("le voci fuori norma hanno motivi e azione correttiva (dove il registro ha una regola)", () => {
    for (const r of registers.filter((x) => !["manutenzione", "rifiuti"].includes(x.id))) {
      for (let i = 0; i < 20; i++) {
        const e = demoEntry(r, { limits: LIMITS, nonConforming: true });
        expect(e.reasons.length, `${r.id}: ${JSON.stringify(e.values)}`).toBeGreaterThan(0);
        expect(e.correctiveNote).not.toBe("");
      }
    }
  });

  test("ritmo dal calendario del piano, altrimenti predefinito; mai voci nel futuro", () => {
    const controls = [
      { register: "olio", frequency: { type: "giornaliera", moments: ["apertura", "chiusura"], weekdays: ["lun"] } },
      { register: "lavastoviglie", frequency: { type: "settimanale" } },
    ];
    expect(demoRate("olio", controls)).toEqual({ perDay: [2, 2], weekdays: ["lun"] });
    expect(demoRate("lavastoviglie", controls)).toEqual({ perWeek: 1 });
    expect(demoRate("inizio-lavoro", controls)).toEqual({ perDay: [1, 1] });

    // Lunedì 2 – domenica 8 novembre 2026: solo il lunedì, due volte.
    const days = Array.from({ length: 7 }, (_, i) => new Date(2026, 10, 2 + i));
    const now = new Date(2026, 10, 9);
    const olio = demoSchedule(demoRate("olio", controls), days, now);
    expect(olio).toHaveLength(2);
    expect(olio.every((d) => d.getDay() === 1)).toBe(true);
    expect(demoSchedule({ perWeek: 1 }, days, now)).toHaveLength(1);
    expect(demoSchedule({ perDay: [1, 1] }, days, new Date(2026, 10, 4, 0, 0)).every((d) => d <= new Date(2026, 10, 4))).toBe(true);
  });
});

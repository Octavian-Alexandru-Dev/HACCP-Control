import { test, expect } from "@playwright/test";
import {
  columnForTime, buildTemperatureGrid, REPORT_HOURS, TEMPERATURE_SLOTS, slotForTime, columnForLog, slotLabel,
} from "../src/core/temperatureGrid.js";
import {
  CHECKLIST_INIZIO_LAVORO as CL, checklistAnomalies, checklistMissing, checklistReasons, checklistCorrectiveNote, isAnomaly, weekStart,
} from "../src/core/checklists.js";
import { registerById } from "../src/core/registers.js";

// Logica pura delle schede del manuale (senza browser): griglia delle
// temperature (colonne 10/13/18/21, una riga per giorno e apparecchio) e
// check-list d'inizio lavoro.
const at = (h, m = 0, d = 27) => new Date(2026, 10, d, h, m);

test.describe("Schede del manuale: logica", () => {
  test("ogni lettura va nella colonna oraria più vicina", () => {
    expect(REPORT_HOURS).toEqual([10, 13, 18, 21]);
    expect(columnForTime(at(7, 30))).toBe(0);
    expect(columnForTime(at(11, 29))).toBe(0);
    expect(columnForTime(at(11, 31))).toBe(1);
    expect(columnForTime(at(15, 31))).toBe(2);
    expect(columnForTime(at(19, 31))).toBe(3);
    expect(columnForTime(at(23, 50))).toBe(3);
  });

  test("griglia: una riga per giorno e apparecchio, letture ordinate, range dall'anagrafica", () => {
    const logs = [
      { id: "a", equipmentId: "e2", equipmentName: "Frigo bibite", zoneName: "Bar", value: 3, at: at(10, 5) },
      { id: "b", equipmentId: "e1", equipmentName: "Freezer cucina", zoneName: "Cucina", value: -19, at: at(21, 2) },
      { id: "c", equipmentId: "e2", equipmentName: "Frigo bibite", zoneName: "Bar", value: 4, at: at(9, 55) },
      { id: "d", equipmentId: "e2", equipmentName: "Frigo bibite", zoneName: "Bar", value: 2, at: at(13, 0, 28) },
    ];
    const rows = buildTemperatureGrid(logs, { equipment: [{ id: "e2", tMin: 0, tMax: 4 }] });
    expect(rows.map((r) => `${r.day} ${r.equipmentName}`)).toEqual(["2026-11-27 Frigo bibite", "2026-11-27 Freezer cucina", "2026-11-28 Frigo bibite"]);
    expect(rows[0].cells[0].map((l) => l.id)).toEqual(["c", "a"]);
    expect(rows[0].range).toEqual({ min: 0, max: 4 });
    expect(rows[1].cells[3].map((l) => l.id)).toEqual(["b"]);
    expect(rows[2].cells[1].map((l) => l.id)).toEqual(["d"]);
  });

  test("le fasce della compilazione sono le colonne del report; la fascia scelta vince sull'ora", () => {
    expect(TEMPERATURE_SLOTS.map((s) => s.label)).toEqual(["Ore 10:00", "Ore 13:00", "Ore 18:00", "Ore 21:00"]);
    expect(slotForTime(at(8, 40))).toBe("ore-10");
    expect(slotForTime(at(19, 20))).toBe("ore-18");
    expect(slotForTime(at(20, 0))).toBe("ore-21");
    // Il controllo delle 18 fatto alle 19:40 resta nella colonna 18.
    expect(columnForLog({ slot: "ore-18" }, at(19, 40))).toBe(2);
    // Letture registrate con le fasce di prima: colonna dall'ora.
    expect(columnForLog({ slot: "chiusura" }, at(18, 10))).toBe(2);
    expect(columnForLog({ slot: "chiusura" }, at(21, 30))).toBe(3);
    expect(slotLabel("meta-giornata")).toBe("Metà giornata");
    const rows = buildTemperatureGrid([
      { id: "x", equipmentId: "e1", slot: "ore-18", value: 3, at: at(19, 40) },
      { id: "y", equipmentId: "e1", slot: "apertura", value: 2, at: at(9, 0) },
    ]);
    expect(rows[0].cells.map((c) => c.map((l) => l.id))).toEqual([["y"], [], ["x"], []]);
  });

  test("check-list: domande della scheda, anomalie secondo il verso di ogni domanda", () => {
    // 12 domande: la scheda § 8.6.1 del manuale chiede anche attrezzature e congelatori.
    expect(CL.questions).toHaveLength(12);
    const rifiuti = CL.questions.find((q) => q.id === "rifiuti");
    expect(isAnomaly(rifiuti, true)).toBe(true);   // rifiuti presenti → anomalia
    expect(isAnomaly(rifiuti, false)).toBe(false);
    const locali = CL.questions.find((q) => q.id === "locali");
    expect(isAnomaly(locali, false)).toBe(true);
    const allOk = Object.fromEntries(CL.questions.map((q) => [q.id, q.ok]));
    expect(checklistReasons(CL, { answers: allOk })).toEqual([]);
    const values = { answers: { ...allOk, lavaggio: false }, actions: { lavaggio: [1] }, notes: {} };
    expect(checklistAnomalies(CL, values).map((a) => a.actions)).toEqual([["Lavare e asciugare le mani"]]);
    expect(checklistCorrectiveNote(CL, values)).toBe("Mani lavate → Lavare e asciugare le mani");
    expect(checklistMissing(CL, { answers: { locali: true } }).unanswered).toHaveLength(11);
    expect(checklistMissing(CL, { answers: { ...allOk, lavaggio: false } }).withoutAction).toHaveLength(1);
    expect(weekStart(new Date(2026, 10, 29)).getDate()).toBe(23); // domenica → lunedì 23
    // È un registro del catalogo: rientra in moduli, navigazione e report.
    expect(registerById("inizio-lavoro")).toMatchObject({ kind: "checklist", group: "quotidiani" });
    expect(registerById("inizio-lavoro").check(values)).toEqual(["Mani lavate: no"]);
  });
});

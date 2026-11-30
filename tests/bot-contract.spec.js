import { test, expect } from "@playwright/test";
import { readFile, readdir, stat } from "node:fs/promises";
import { validateManifest, validatePlugin } from "../bot/contract/validateManifest.js";
import plugin from "../bot/plugin.js";
import { buildTemperatureLog, buildProduction, buildRegisterEntry } from "../src/core/records.js";

// Contratto dell'interfaccia comune del bot (Automation-BOT/contract,
// copia in bot/contract/): il manifest e il plugin di HACCP la
// rispettano, il validatore rifiuta davvero ciò che la viola, e ciò che
// l'assistente prepara ha la stessa forma di ciò che scrive l'app.
// Nessun browser: test di contratto puri. I test con il runtime vero del
// bot (firma delle bozze, Firestore REST sull'emulatore) stanno in
// Automation-BOT/test.
const manifest = JSON.parse(await readFile(new URL("../bot/haccp.manifest.json", import.meta.url), "utf8"));
const clone = () => JSON.parse(JSON.stringify(manifest));

// ctx minimo in memoria, con la stessa interfaccia che dà il bot.
function fakeCtx(collections) {
  const SERVER_TIME = { __serverTime: true };
  let n = 0;
  class ToolError extends Error { constructor(code, message, data) { super(message); this.code = code; this.data = data; } }
  const now = new Date("2026-11-27T09:30:00Z");
  return {
    db: {
      SERVER_TIME,
      newId: () => `id${++n}`,
      get: async (path, { meta } = {}) => {
        const [c, id] = path.split("/");
        const doc = (collections[c] || []).find((d) => d.id === id) || null;
        return meta ? { doc, updateTime: "t" } : doc;
      },
      query: async (c) => collections[c] || [],
    },
    user: { uid: "u1", name: "Operatore di test", role: "operatore" },
    now,
    clock: { now, wall: new Date(2026, 10, 27, 10, 30), today: "2026-11-27", dayStart: new Date("2026-11-26T23:00:00Z"), monthStart: new Date("2026-10-31T23:00:00Z"), toWall: (d) => d, formatTime: () => "10:30", formatDate: () => "27/11/2026" },
    via: "assistente",
    conversationId: "conv-1",
    ToolError,
    ok: (data) => ({ ok: true, data, draft: null, warnings: [], error: null }),
    fail: (code, message, data = null) => ({ ok: false, data, draft: null, warnings: [], error: { code, message } }),
    draft: async (d) => ({ ok: true, data: { result: d.result || {} }, draft: { draftId: "x", ...d }, warnings: [], error: null }),
  };
}

const keys = (o) => Object.keys(o).sort();

test.describe("Interfaccia comune del bot", () => {
  test("manifest e plugin di HACCP rispettano l'interfaccia", () => {
    expect(validateManifest(manifest)).toEqual([]);
    expect(validatePlugin(plugin)).toEqual([]);
    expect(manifest.app).toBe("haccp");
    expect(manifest.tools.filter((t) => t.status === "implemented").length).toBeGreaterThan(10);
  });

  test("il validatore rifiuta le violazioni", () => {
    const noPrefix = clone(); noPrefix.tools[3].name = "menu_oggi_riepilogo";
    expect(validateManifest(noPrefix).join("\n")).toMatch(/deve iniziare con "haccp_"/);

    const writeDirect = clone(); writeDirect.tools.find((t) => t.name === "haccp_produzione_prepara").kind = "commit";
    expect(validateManifest(writeDirect).join("\n")).toMatch(/solo haccp_bozza_conferma può essere "commit"/);

    const missing = clone(); missing.tools = missing.tools.filter((t) => t.name !== "haccp_bozza_annulla");
    expect(validateManifest(missing).join("\n")).toMatch(/manca lo strumento obbligatorio haccp_bozza_annulla/);

    const badVerb = clone(); badVerb.tools[3].name = "haccp_oggi_trova";
    expect(validateManifest(badVerb).join("\n")).toMatch(/verbo comune/);

    const dup = clone(); dup.tools.push({ ...dup.tools[3] });
    expect(validateManifest(dup).join("\n")).toMatch(/ripetuto/);

    const oldVersion = clone(); oldVersion.interfaceVersion = "0.9";
    expect(validateManifest(oldVersion).join("\n")).toMatch(/interfaceVersion/);

    const noRules = clone(); noRules.instructions = [];
    expect(validateManifest(noRules).join("\n")).toMatch(/instructions/);

    const badRole = clone(); badRole.tools[3].roles = ["cuoco"];
    expect(validateManifest(badRole).join("\n")).toMatch(/ruoli non dichiarati/);

    const readWithDraft = clone(); readWithDraft.tools.find((t) => t.name === "haccp_lotti_cerca").kind = "draft";
    expect(validateManifest(readWithDraft).join("\n")).toMatch(/deve essere "read"/);

    const orphan = { ...plugin, handlers: { ...plugin.handlers, haccp_magia_prepara: () => {} } };
    expect(validatePlugin(orphan).join("\n")).toMatch(/gestore senza strumento/);
  });

  test("plugin e moduli condivisi non importano Firebase e bot/files.json è completo", async () => {
    const { files } = JSON.parse(await readFile(new URL("../bot/files.json", import.meta.url), "utf8"));
    const sources = ["bot/plugin.js"];
    for (const f of files) {
      const p = new URL(`../${f}`, import.meta.url);
      if ((await stat(p)).isDirectory()) sources.push(...(await readdir(p)).filter((x) => x.endsWith(".js")).map((x) => `${f}/${x}`));
      else sources.push(f);
    }
    for (const s of sources) {
      const code = await readFile(new URL(`../${s}`, import.meta.url), "utf8");
      expect(code, s).not.toMatch(/from "firebase/);
      expect(code, s).not.toMatch(/from "react/);
      // Ogni import relativo cade dentro i file dichiarati (il bot copia solo quelli).
      for (const [, rel] of code.matchAll(/from "(\.[^"]+)"/g)) {
        const target = new URL(rel, new URL(`../${s}`, import.meta.url)).pathname.slice(new URL("../", import.meta.url).pathname.length);
        expect(["bot/", ...files].some((f) => target === f || target.startsWith(`${f.replace(/\/$/, "")}/`) || target.startsWith("bot/")), `${s} → ${rel}`).toBe(true);
      }
    }
  });

  test("una temperatura fuori range senza azione correttiva chiede NEEDS_ACTION", async () => {
    const ctx = fakeCtx({ equipment: [{ id: "eq1", name: "Frigo bibite", zoneId: "z1", tMin: 0, tMax: 4 }], zones: [{ id: "z1", name: "Bar" }], temperatureLogs: [] });
    const res = await plugin.handlers.haccp_temperatura_prepara({ apparecchio: "frigo bibite", valore: 9 }, ctx);
    expect(res.ok).toBe(false);
    expect(res.error.code).toBe("NEEDS_ACTION");
    const okRes = await plugin.handlers.haccp_temperatura_prepara({ apparecchio: "frigo bibite", valore: 9, azioneCorrettiva: "Spostate le bibite" }, ctx);
    expect(okRes.draft.writes).toHaveLength(1);
    const data = okRes.draft.writes[0].data;
    // Stessa forma della lettura scritta dall'app, più via/conversationId e i due orari.
    const fromApp = buildTemperatureLog({ equipmentId: "eq1", zoneId: "z1", value: 9, slot: "ore-10", outOfRange: true, correctiveNote: "x", userId: "u", userName: "n" });
    expect(keys(data)).toEqual(keys({ ...fromApp, via: 1, conversationId: 1, recordedAt: 1, createdAt: 1 }));
    expect(data).toMatchObject({ value: 9, outOfRange: true, correctiveNote: "Spostate le bibite", source: "manual", via: "assistente", slot: "ore-10" });
  });

  test("più apparecchi con lo stesso nome rispondono AMBIGUOUS con i candidati", async () => {
    const ctx = fakeCtx({ equipment: [{ id: "a", name: "Frigo carni", tMin: 0, tMax: 4 }, { id: "b", name: "Frigo pesce", tMin: 0, tMax: 2 }], zones: [], temperatureLogs: [] });
    const res = await plugin.handlers.haccp_temperatura_prepara({ apparecchio: "frigo", valore: 3 }, ctx).catch((e) => e);
    expect(res.code).toBe("AMBIGUOUS");
    expect(res.data.candidates.map((c) => c.nome)).toEqual(["Frigo carni", "Frigo pesce"]);
  });

  test("una produzione preparata dal bot ha lotto e voce come quelli dell'app (FEFO, allergeni, food cost)", async () => {
    const ctx = fakeCtx({
      recipes: [{ id: "r1", name: "Ragù", portions: 10, shelfLifeDays: 3, storage: "0/+4 °C", ingredients: [
        { productId: "p1", name: "Macinato", qty: 1, unit: "kg" }, { productId: "p2", name: "Sedano", qty: 100, unit: "g" }] }],
      products: [{ id: "p1", name: "Macinato", baseUnit: "kg", unitCost: 9.5, allergens: [] }, { id: "p2", name: "Sedano", baseUnit: "kg", unitCost: 3, allergens: ["sedano"] }],
      lots: [
        { id: "l-late", code: "M-2", product: "Macinato", productId: "p1", status: "disponibile", expiry: "2026-12-10" },
        { id: "l-soon", code: "M-1", product: "Macinato", productId: "p1", status: "disponibile", expiry: "2026-11-29" },
      ],
      settings: [],
    });
    const res = await plugin.handlers.haccp_produzione_prepara({ ricetta: "ragu", porzioni: 20 }, ctx);
    expect(res.ok).toBe(true);
    const [lotW, entryW] = res.draft.writes;
    expect(lotW.path).toMatch(/^lots\//);
    expect(entryW.path).toMatch(/^registerEntries\//);
    const lot = lotW.data;
    expect(lot.ingredients[0]).toMatchObject({ name: "Macinato", qty: 2, lotCode: "M-1" }); // FEFO + dose raddoppiata
    expect(lot.allergens).toEqual(["sedano"]);
    expect(lot.cost).toBe(19.6); // 2 kg × 9,5 + 0,2 kg × 3
    expect(lot.expiry).toBe("2026-11-30");
    expect(entryW.data.lotId).toBe(lotW.path.split("/")[1]);
    expect(res.draft.warnings.join(" ")).toMatch(/Nessun lotto in magazzino per Sedano/);
    // Forma identica a quella dell'app (productions.js usa le stesse funzioni).
    const app = buildProduction({ recipe: { id: "r1", name: "Ragù", shelfLifeDays: 3 }, quantity: "", portions: 20, ingredientLots: [], allergens: [], userId: "u", userName: "n", lotId: "L" });
    expect(keys(lot)).toEqual(keys({ ...app.lot, via: 1, conversationId: 1, recordedAt: 1, createdAt: 1 }));
    expect(keys(entryW.data)).toEqual(keys({ ...buildRegisterEntry({ ...app.entry, via: "assistente" }), recordedAt: 1, createdAt: 1 }));
  });

  test("check-list dal bot: tutte le risposte, azione correttiva per ogni anomalia, stessa voce dell'app", async () => {
    const ctx = fakeCtx({ settings: [] });
    // 12 domande (manuale § 8.6.1): anche attrezzature e congelatori.
    const allOk = { locali: true, rifiuti: false, attrezzature: true, utensili: true, celle: true, piani: true, vesti: true, monili: true, lavaggio: true, ferite: false, temperature: true, "temperature-congelatori": true };
    const missing = await plugin.handlers.haccp_checklist_prepara({ risposte: { locali: true } }, ctx);
    expect(missing.error.code).toBe("NEEDS_ACTION");
    const noAction = await plugin.handlers.haccp_checklist_prepara({ risposte: { ...allOk, lavaggio: "no" } }, ctx);
    expect(noAction.error.code).toBe("NEEDS_ACTION");
    expect(noAction.error.message).toMatch(/Lavare e asciugare le mani/);
    const res = await plugin.handlers.haccp_checklist_prepara({ risposte: { ...allOk, lavaggio: false }, azioni: { lavaggio: [2] } }, ctx);
    expect(res.draft.summary).toBe("Check-list inizio lavoro: 1 anomalia · Mani lavate → Lavare e asciugare le mani");
    const data = res.draft.writes[0].data;
    expect(data).toMatchObject({ registerType: "inizio-lavoro", nonConforming: true, reasons: ["Mani lavate: no"], via: "assistente" });
    expect(data.values.actions).toEqual({ lavaggio: [1] });
  });
});

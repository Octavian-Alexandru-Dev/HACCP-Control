import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { validateManifest } from "../bot/validateManifest.js";

// Contratto dell'interfaccia comune del bot (docs/bot/interfaccia-comune.md):
// il manifest di HACCP la rispetta, e il validatore rifiuta davvero ciò
// che la viola. Nessun browser: test di contratto puri.
const manifest = JSON.parse(await readFile(new URL("../bot/haccp.manifest.json", import.meta.url), "utf8"));
const clone = () => JSON.parse(JSON.stringify(manifest));

test.describe("Interfaccia comune del bot", () => {
  test("il manifest di HACCP rispetta l'interfaccia", () => {
    expect(validateManifest(manifest)).toEqual([]);
    expect(manifest.app).toBe("haccp");
  });

  test("il validatore rifiuta le violazioni", () => {
    const noPrefix = clone(); noPrefix.tools[3].name = "menu_ricette_cerca";
    expect(validateManifest(noPrefix).join("\n")).toMatch(/deve iniziare con "haccp_"/);

    const writeDirect = clone(); writeDirect.tools.find((t) => t.name === "haccp_produzione_prepara").kind = "commit";
    expect(validateManifest(writeDirect).join("\n")).toMatch(/solo haccp_bozza_conferma può essere "commit"/);

    const missing = clone(); missing.tools = missing.tools.filter((t) => t.name !== "haccp_bozza_annulla");
    expect(validateManifest(missing).join("\n")).toMatch(/manca lo strumento obbligatorio haccp_bozza_annulla/);

    const badVerb = clone(); badVerb.tools[3].name = "haccp_ricette_trova";
    expect(validateManifest(badVerb).join("\n")).toMatch(/verbo comune/);

    const dup = clone(); dup.tools.push({ ...dup.tools[3] });
    expect(validateManifest(dup).join("\n")).toMatch(/ripetuto/);

    const oldVersion = clone(); oldVersion.interfaceVersion = "0.9";
    expect(validateManifest(oldVersion).join("\n")).toMatch(/interfaceVersion/);

    const noRules = clone(); noRules.instructions = [];
    expect(validateManifest(noRules).join("\n")).toMatch(/instructions/);
  });
});

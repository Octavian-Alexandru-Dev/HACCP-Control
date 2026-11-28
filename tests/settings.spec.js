// Impostazioni → Aspetto: i temi del menù digitale, chiaro/scuro/automatico,
// personali per account, applicati subito, ricordati dal dispositivo e
// dall'account; report ed etichette sempre su bianco. Il menu laterale
// (sposta/nascondi) è coperto da home-nav.spec.js.
import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_ADMIN, TEST_OPERATOR } from "./test-env";
import { resetAppearanceByName, appearanceByName } from "./firestore-cleanup";
import { THEMES, MODES, contrastRatio, appearanceCss, normalizeAppearance } from "../src/ui/themes.js";

const MENU_THEMES = ["rustica", "ciro", "uliveto", "minimal", "bianco_terracotta", "bianco_oliva", "bianco_vino"];

const cssVar = (page, name) => page.evaluate((n) => globalThis.getComputedStyle(globalThis.document.documentElement).getPropertyValue(n).trim(), name);

async function openSettings(page) {
  await page.getByRole("navigation", { name: "Sezioni" }).getByRole("button", { name: "Impostazioni", exact: true }).click();
  await expect(page.getByRole("region", { name: "Aspetto" })).toBeVisible();
}

test.describe("Temi (contratto)", () => {
  test("gli stessi temi del menù, leggibili in chiaro e in scuro", () => {
    expect(Object.keys(THEMES).sort()).toEqual([...MENU_THEMES].sort());
    for (const [id, t] of Object.entries(THEMES)) {
      for (const scheme of t.darkOnly ? ["dark"] : ["light", "dark"]) {
        const c = t[scheme];
        const where = `${id}/${scheme}`;
        for (const surface of [c.bg, c.card, c.bgAlt]) {
          expect(contrastRatio(c.ink, surface), `${where} testo`).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(c.inkSoft, surface), `${where} testo secondario`).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrastRatio(c.accent, c.bg), `${where} accento`).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(c.primaryInk, c.primary), `${where} pulsante`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  test("valori salvati non validi tornano al predefinito; automatico usa la media query", () => {
    expect(normalizeAppearance({ theme: "inesistente", mode: "boh" })).toEqual({ theme: "minimal", mode: "auto" });
    expect(normalizeAppearance(null)).toEqual({ theme: "minimal", mode: "auto" });
    expect(appearanceCss({ theme: "uliveto", mode: "auto" })).toContain("prefers-color-scheme: dark");
    expect(appearanceCss({ theme: "uliveto", mode: "light" })).not.toContain("prefers-color-scheme");
    expect(appearanceCss({ theme: "ciro", mode: "light" })).toContain(`--bg: ${THEMES.ciro.dark.bg}`);
    expect(MODES.map((m) => m.label)).toEqual(["Automatico", "Chiaro", "Scuro"]);
  });
});

test("la modalità demo in Impostazioni è solo dell'admin", async ({ page }) => {
  await page.goto("/");
  await staffLogin(page, TEST_OPERATOR);
  await openSettings(page);
  await expect(page.getByRole("region", { name: "Menu laterale" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Modalità demo" })).toHaveCount(0);
});

test.describe.serial("Impostazioni → Aspetto", () => {
  test.afterAll(async () => { await resetAppearanceByName("Valentin"); });

  test("tema e scuro si applicano subito e restano dopo il ricaricamento", async ({ page }) => {
    test.setTimeout(45_000);
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await staffLogin(page, TEST_ADMIN);
    await openSettings(page);
    expect(await cssVar(page, "--bg")).toBe(THEMES.minimal.light.bg);

    const themes = page.getByRole("radiogroup", { name: "Tema" });
    await expect(themes.getByRole("radio")).toHaveCount(MENU_THEMES.length);
    await themes.getByRole("radio", { name: /Uliveto/ }).click();
    await expect(themes.getByRole("radio", { name: /Uliveto/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "uliveto");
    expect(await cssVar(page, "--bg")).toBe(THEMES.uliveto.light.bg);
    expect(await cssVar(page, "--font-body")).toContain("Work Sans");

    const modes = page.getByRole("radiogroup", { name: "Chiaro o scuro" });
    await modes.getByRole("radio", { name: /Scuro/ }).click();
    await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
    expect(await cssVar(page, "--bg")).toBe(THEMES.uliveto.dark.bg);

    // Automatico segue il dispositivo.
    await modes.getByRole("radio", { name: /Automatico/ }).click();
    expect(await cssVar(page, "--bg")).toBe(THEMES.uliveto.light.bg);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(() => cssVar(page, "--bg")).toBe(THEMES.uliveto.dark.bg);
    await page.emulateMedia({ colorScheme: "light" });
    await modes.getByRole("radio", { name: /Scuro/ }).click();
    // Salvato sull'account (la scrittura non è attesa: offline-first), prima
    // di ricaricare: un ricaricamento immediato può perderla.
    await expect.poll(() => appearanceByName("Valentin"), { timeout: 10_000 }).toEqual({ theme: "uliveto", mode: "dark" });

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "uliveto");
    await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
    expect(await cssVar(page, "--bg")).toBe(THEMES.uliveto.dark.bg);
  });

  test("su un altro dispositivo il tema arriva dall'account", async ({ page }) => {
    await page.goto("/");
    // Browser nuovo: prima dell'accesso il tema è quello predefinito.
    await expect(page.locator("html")).toHaveAttribute("data-theme", "minimal");
    await staffLogin(page, TEST_ADMIN);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "uliveto", { timeout: 10_000 });
    await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  });

  test("Notte di Cirò è sempre scuro; report sempre su bianco", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await staffLogin(page, TEST_ADMIN);
    await openSettings(page);
    await page.getByRole("radiogroup", { name: "Tema" }).getByRole("radio", { name: /Notte di Cirò/ }).click();
    expect(await cssVar(page, "--bg")).toBe(THEMES.ciro.dark.bg);
    const modes = page.getByRole("radiogroup", { name: "Chiaro o scuro" });
    for (const radio of await modes.getByRole("radio").all()) await expect(radio).toBeDisabled();
    await expect(page.getByText(/è un tema scuro/)).toBeVisible();

    // Le schede di stampa ignorano il tema scelto.
    await page.goto("/?print=1");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "minimal");
    expect(await cssVar(page, "--bg")).toBe(THEMES.minimal.light.bg);
  });
});

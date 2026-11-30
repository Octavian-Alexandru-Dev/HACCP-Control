import { test, expect } from "@playwright/test";
import { staffLogin } from "./helpers/staffLogin";
import { TEST_OPERATOR } from "./test-env";

// Resoconto degli ultimi 30 giorni in Home e anteprima dello scontrino
// "Stato dei registri HACCP" (lo stampa la cassa del menù). Gli stati
// felice/triste/disperata e "cosa manca" sono coperti dalla logica pura
// (status-report.spec.js): qui struttura, coerenza tra Home e scontrino,
// navigazione e resa su telefono. I giorni passati non cambiano durante
// il run (gli altri test registrano con l'ora di adesso, e oggi è escluso).
const nav = (page) => page.getByRole("navigation", { name: "Sezioni" });

test.describe("Stato dei registri HACCP", () => {
  test("Home: resoconto degli ultimi 30 giorni in cima, coerente con lo scontrino", async ({ page }) => {
    await page.goto("/");
    await staffLogin(page, TEST_OPERATOR);

    const summary = page.getByRole("region", { name: "Ultimi 30 giorni" });
    await expect(summary).toBeVisible({ timeout: 10_000 });
    await expect(summary.getByRole("heading")).toHaveText(/^Ultimi 30 giorni: (tutto compilato|manca 1 voce|mancano \d+ voci|nessuna registrazione)$/);
    await expect(summary.getByText(/^(In regola|Da recuperare|Nessun dato)$/)).toBeVisible();
    await expect(summary.getByTestId("month-day")).toHaveCount(30);
    // Nessun linguaggio di "ritardo".
    await expect(summary.getByText(/ritard|saltat/i)).toHaveCount(0);

    // Viene prima del calendario "Da fare".
    const summaryBox = await summary.boundingBox();
    const todoBox = await page.getByTestId("todo-card").boundingBox();
    expect(summaryBox.y).toBeLessThan(todoBox.y);

    const complete = Number((await summary.getByTestId("month-summary-days").innerText()).match(/in (\d+) giorni su 30/)[1]);
    expect(await summary.locator('[data-state="completo"]').count()).toBe(complete);

    await summary.getByRole("button", { name: "Anteprima scontrino" }).click();
    await expect(page).toHaveURL(/sezione=scontrino/);
    const paper = page.getByTestId("receipt-paper");
    await expect(paper).toBeVisible({ timeout: 10_000 });
    const lines = await paper.getByTestId("receipt-line").allInnerTexts();
    const month = lines.find((l) => /GIORNI SU 30|tutto compilato +\d+ su 30/.test(l));
    expect(month, lines.join("\n")).toBeTruthy();
    const printed = month.includes("30 GIORNI SU 30") ? 30 : Number(month.match(/(\d+) su 30/)[1]);
    expect(printed).toBe(complete);
  });

  test("anteprima: scontrino da 42 colonne con la mucca e i dati di adesso", async ({ page }) => {
    await page.goto("/");
    await staffLogin(page, TEST_OPERATOR);
    await nav(page).getByRole("button", { name: "Scontrino stato HACCP", exact: true }).click();

    const paper = page.getByTestId("receipt-paper");
    await expect(paper).toBeVisible({ timeout: 10_000 });
    const cow = paper.getByTestId("receipt-cow");
    await expect(cow).toBeVisible();
    const mood = await cow.getAttribute("data-mood");
    expect(["happy", "sad", "worst"]).toContain(mood);
    await expect(cow).toHaveAttribute("aria-label", /^Mucca (felice|triste|disperata)/);
    // La mucca è un disegno vero (canvas a 1 bit), non vuoto.
    const inked = await cow.locator("canvas").evaluate((c) => {
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let black = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] === 0) black++;
      return black;
    });
    expect(inked).toBeGreaterThan(1000);

    const title = paper.getByTestId("receipt-title");
    const expected = { happy: /^TUTTO COMPILATO$/, sad: /^\d+ VOC[EI] DA FARE$/, worst: /^REGISTRI FERMI$/ }[mood];
    await expect(title).toHaveText(expected);

    const lines = await paper.getByTestId("receipt-line").allInnerTexts();
    for (const l of lines) expect(l.length, l).toBeLessThanOrEqual(42);
    expect(lines.some((l) => l.trim() === "Stato dei registri HACCP")).toBe(true);
    expect(lines.some((l) => l.startsWith("ULTIMI 30 GIORNI"))).toBe(true);
    expect(lines.some((l) => l.trim() === "DOCUMENTO INTERNO")).toBe(true);
    expect(lines.join("\n")).not.toMatch(/ritard|saltat|Rosina/i);

    // Si torna alla Home.
    await page.getByRole("button", { name: /indietro/i }).first().click();
    await expect(page.getByRole("region", { name: "Ultimi 30 giorni" })).toBeVisible();
  });

  test("anteprima di domani alle 11:30 (o di un altro giorno) con i dati di adesso", async ({ page }) => {
    await page.goto("/?sezione=scontrino");
    await staffLogin(page, TEST_OPERATOR);
    const paper = page.getByTestId("receipt-paper");
    await expect(paper).toBeVisible({ timeout: 10_000 });
    const when = page.getByTestId("receipt-when");
    const choice = page.getByRole("group", { name: "Scontrino di" });
    await expect(choice.getByRole("button", { name: "Adesso" })).toHaveAttribute("aria-pressed", "true");
    await expect(when).toContainText("Stampa ora");

    const stamp = (d) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
    const stampLine = async () => (await paper.getByTestId("receipt-line").allInnerTexts()).find((l) => /\d\d\/\d\d\/\d{4} · \d\d:\d\d/.test(l));

    // Domani: l'ora è quella della stampa automatica del menù (di base 11:30).
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    await choice.getByRole("button", { name: "Domani alle 11:30" }).click();
    await expect(choice.getByRole("button", { name: "Domani alle 11:30" })).toHaveAttribute("aria-pressed", "true");
    await expect(when).toContainText(`${tomorrow.getDate()}/${tomorrow.getMonth() + 1} alle 11:30`);
    await expect.poll(stampLine).toContain(`${stamp(tomorrow)} · 11:30`);
    await expect(paper.getByTestId("receipt-cow")).toBeVisible();

    // Un altro giorno, dal calendario.
    const later = new Date();
    later.setDate(later.getDate() + 3);
    const iso = `${later.getFullYear()}-${String(later.getMonth() + 1).padStart(2, "0")}-${String(later.getDate()).padStart(2, "0")}`;
    await choice.getByLabel("Altro giorno").fill(iso);
    await expect.poll(stampLine).toContain(`${stamp(later)} · 11:30`);
    await expect(choice.getByRole("button", { name: "Domani alle 11:30" })).toHaveAttribute("aria-pressed", "false");

    await choice.getByRole("button", { name: "Adesso" }).click();
    await expect.poll(stampLine).toContain(stamp(new Date()));
  });

  test("telefono: resoconto e scontrino senza scorrimento laterale", async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 851 });
    await page.goto("/");
    await staffLogin(page, TEST_OPERATOR);
    const summary = page.getByRole("region", { name: "Ultimi 30 giorni" });
    await expect(summary).toBeVisible({ timeout: 10_000 });
    const preview = summary.getByRole("button", { name: "Anteprima scontrino" });
    expect((await preview.boundingBox()).height).toBeGreaterThanOrEqual(48);
    const overflow = () => page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.document.documentElement.clientWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);

    await preview.click();
    await expect(page.getByTestId("receipt-paper")).toBeVisible({ timeout: 10_000 });
    expect(await overflow()).toBeLessThanOrEqual(0);
  });
});

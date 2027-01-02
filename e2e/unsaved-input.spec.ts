import { expect, test } from "@playwright/test";
import { section, setUp } from "./application-steps.ts";
import { answer } from "./ask.ts";
import {
  bookings,
  hold,
  importExpenses,
  openImport,
  receipt,
  uploadReceipt,
} from "./payment-steps.ts";

test("Ein zweites Hochladen behält Belege ohne Buchung und ihre Auswahl", async ({ page }) => {
  const { receipts } = await importExpenses(page, "Testladen");
  const first = receipts.getByLabel("Ausgabe für erster.pdf");
  const second = receipts.getByLabel("Ausgabe für zweiter.pdf");
  await uploadReceipt(receipts, "erster.pdf");
  await expect(first).toBeVisible();
  await first.selectOption({ index: 1 });
  const chosen = await first.inputValue();
  await uploadReceipt(receipts, "zweiter.pdf");
  await expect(second).toBeVisible();
  await expect(first).toHaveValue(chosen);

  // The same file again is no other receipt.
  await uploadReceipt(receipts, "erster.pdf");
  await expect(receipts.getByLabel("Belegdateien auswählen")).toHaveCount(0);
  await expect(first).toHaveCount(1);
  await expect(first).toHaveValue(chosen);

  await receipts.getByRole("button", { name: "Verknüpfen und speichern" }).click();
  await expect(first).toHaveCount(0);
  await expect(second).toBeVisible();
  await expect(receipts.getByRole("heading", { level: 3 })).toBeFocused();
});

test("Filtern behält getippte Begründungen und gewählte Belege", async ({ page }) => {
  const { expenses } = await importExpenses(page, "Ahornladen", "Birkenladen", "Buchenladen");
  const details = expenses.getByRole("button", { name: /^Details zu / });
  const entry = (name: string) => expenses.getByRole("listitem").filter({ hasText: name });
  const search = expenses.getByLabel("Ausgaben durchsuchen");
  const reason = expenses.getByLabel("Warum es keinen Beleg gibt");
  await entry("Ahornladen")
    .getByRole("button", { name: /^Details/ })
    .click();
  await entry("Ahornladen").getByRole("button", { name: "Begründung ändern" }).click();
  await reason.fill("Lange getippte Begründung");
  await entry("Birkenladen")
    .getByRole("button", { name: /^Details/ })
    .click();
  await entry("Birkenladen").getByRole("button", { name: "Beleg hinzufügen" }).click();
  const file = expenses.getByLabel("Beleg zu dieser Ausgabe hochladen");
  await file.setInputFiles([receipt("beleg.pdf")]);

  await search.fill("Buchenladen");
  await expect(expenses.getByText("Angezeigte Ausgaben: 1")).toBeVisible();
  await expect(details).toHaveCount(3);
  await expect(reason).toHaveValue("Lange getippte Begründung");
  await expect(file).toHaveValue(/beleg\.pdf$/);
  await expect(search).toBeFocused();

  // Once nothing is open any more, the entries follow the filter again.
  await entry("Ahornladen").getByRole("button", { name: "Abbrechen" }).click();
  await answer(page, true);
  await expect(
    entry("Ahornladen").getByRole("button", { name: "Begründung ändern" }),
  ).toBeFocused();
  await entry("Birkenladen").getByRole("button", { name: "Abbrechen" }).click();
  await answer(page, true);
  await search.fill("Buchen");
  await expect(details).toHaveCount(1);
});

for (const [path, open, label, text] of [
  ["/ideen", "Neue Idee", "Titel der Idee", "Lange Idee"],
  ["/zugaenge", "Zugang anlegen", "Name des Zugangs", "Mein Zugang"],
  ["/vereinsunterlagen", "Unterlage hochladen", "Gültig bis (optional)", "2027-05-01"],
] as const)
  test(`${path} fragt mit getippter Eingabe vor dem Verlassen nach`, async ({ page }) => {
    await setUp(page);
    await page.goto(path);
    const leave = page.getByRole("navigation").getByRole("link", { name: "Akten" }).first();
    await page.getByRole("button", { name: open }).click();
    const field = page.getByLabel(label);
    await field.fill(text);
    await leave.click();
    await answer(page, false, "noch nicht gespeichert");
    await expect(field).toHaveValue(text);

    // Cancelling asks as well, and staying keeps what was typed.
    await page.getByRole("button", { name: "Abbrechen" }).click();
    await answer(page, false, "nicht gespeichert");
    await expect(field).toHaveValue(text);

    // What was given up on purpose needs no second question.
    await page.getByRole("button", { name: "Abbrechen" }).click();
    await answer(page, true);
    await leave.click();
    await expect(page.getByRole("heading", { level: 1, name: "Akten" })).toBeVisible();
  });

test("Vereinsunterlagen fragen auch bei gewählter Datei und geändertem Datum nach", async ({
  page,
}) => {
  await setUp(page);
  await page.goto("/vereinsunterlagen");
  const leave = page.getByRole("navigation").getByRole("link", { name: "Akten" }).first();
  await page.getByRole("button", { name: "Unterlage hochladen" }).click();
  await page.locator("input[type=file]").setInputFiles([receipt("satzung.pdf")]);
  await leave.click();
  await answer(page, false, "noch nicht gespeichert");
  await page.getByRole("main").locator("button[type=submit]").click();
  const edit = page.getByRole("button", { name: "Gültigkeit ändern" });
  await expect(edit).toBeVisible();
  await expect(page.locator("input[type=file]")).toHaveCount(0);

  await edit.click();
  const day = page.getByLabel("satzung.pdf gültig bis");
  await day.fill("2027-05-01");
  await leave.click();
  await answer(page, false, "noch nicht gespeichert");
  await expect(day).toHaveValue("2027-05-01");
  await page.getByRole("button", { name: "Datum speichern" }).click();
  await expect(edit).toBeFocused();
  await leave.click();
  await expect(page.getByRole("heading", { level: 1, name: "Akten" })).toBeVisible();
});

test("Eine neue Idee öffnet sich ohne Rückfrage", async ({ page }) => {
  await setUp(page);
  await page.goto("/ideen");
  await page.getByRole("button", { name: "Neue Idee" }).click();
  await page.getByLabel("Titel der Idee").fill("Sommerwerkstatt");
  await page.getByRole("button", { name: "Idee anlegen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sommerwerkstatt" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("Die Vorschau gilt nur für die Datei, die noch gewählt ist", async ({ page }) => {
  await setUp(page);
  const csv = await openImport(page);
  const preview = page.getByRole("button", { name: "Vorschau anzeigen" });
  const run = page.getByRole("button", { name: "Import übernehmen" });
  const slow = await hold(page, "**/import/vorschau");
  await csv.setInputFiles(bookings("Altladen"));
  await preview.click();
  await slow.arrived;
  await csv.setInputFiles(bookings("Neuladen"));
  slow.release();
  await expect(preview).toHaveAttribute("aria-disabled", "false");
  await expect(page.getByText("Altladen")).toHaveCount(0);
  await expect(run).toHaveCount(0);

  await preview.click();
  await expect(page.getByText("Neuladen").first()).toBeVisible();
  await run.click();
  await expect(page.locator("#import-ergebnis")).toBeFocused();
  await expect(section(page, "Ausgaben").getByRole("heading", { level: 3 })).toHaveText([
    "Neuladen",
  ]);
});

test("Eine während der Übernahme gewählte Datei bleibt gewählt", async ({ page }) => {
  await setUp(page);
  const csv = await openImport(page);
  await csv.setInputFiles(bookings("Altladen"));
  await page.getByRole("button", { name: "Vorschau anzeigen" }).click();
  const slow = await hold(page, "**/zahlungen/import");
  await page.getByRole("button", { name: "Import übernehmen" }).click();
  await slow.arrived;
  await csv.setInputFiles({ ...bookings("Neuladen"), name: "Nachtrag.csv" });
  await csv.focus();
  slow.release();
  await expect(page.locator("#import-ergebnis")).toBeVisible();
  await expect(section(page, "Ausgaben").getByRole("heading", { level: 3 })).toHaveText([
    "Altladen",
  ]);
  await expect(csv).toHaveValue(/Nachtrag\.csv$/);
  await expect(csv).toBeFocused();
});

test("Der einmalige Token bleibt sichtbar, wenn das Nachladen scheitert", async ({ page }) => {
  await setUp(page);
  await page.goto("/zugaenge");
  await page.getByRole("button", { name: "Zugang anlegen" }).click();
  await page.getByLabel("Name des Zugangs").fill("Testzugang");
  await page.route("**/api/zugaenge", (route) =>
    route.request().method() === "GET" ? route.abort() : route.continue(),
  );
  await page.getByRole("button", { name: "Zugang anlegen" }).click();
  const token = page.locator("#new-mcp-token");
  await expect(token).toBeFocused();
  await expect(token).not.toHaveValue("");
  await expect(page.getByRole("alert").filter({ hasText: "Gespeichert, aber" })).toBeVisible();

  await page.unroute("**/api/zugaenge");
  await page.getByRole("button", { name: "Stand neu laden" }).click();
  await expect(page.getByRole("button", { name: "Sperren: Zugang Testzugang" })).toBeVisible();
  await expect(token).toBeVisible();
  const stored = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
  );
  expect(stored).not.toContain(await token.inputValue());
});

test("Nach dem Zuordnen und Lösen von Belegen geht der Fokus nicht verloren", async ({ page }) => {
  const { receipts, expenses } = await importExpenses(page, "Testladen");
  await uploadReceipt(receipts, "erster.pdf");
  await receipts.getByLabel("Ausgabe für erster.pdf").selectOption({ index: 1 });
  // The button that usually gets the focus is gone while its form is open.
  await receipts.getByRole("button", { name: "Belege auswählen" }).click();
  await receipts.getByRole("button", { name: "Verknüpfen und speichern" }).click();
  await expect(receipts.getByLabel("Ausgabe für erster.pdf")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 2, name: "Belege" })).toBeFocused();

  await expenses.getByRole("button", { name: /^Details zu / }).click();
  const unlink = expenses.getByRole("button", { name: "erster.pdf lösen" });
  await expenses.getByRole("button", { name: "Beleg hinzufügen" }).click();
  await unlink.click();
  await answer(page, true);
  await expect(unlink).toHaveCount(0);
  await expect(expenses.getByRole("heading", { level: 3 })).toBeFocused();
});

test("Hochladen nimmt niemandem den Fokus, der schon woanders ist", async ({ page }) => {
  const { receipts, expenses } = await importExpenses(page, "Testladen");
  const slow = await hold(page, "**/zahlungen/belege");
  await uploadReceipt(receipts, "erster.pdf");
  await slow.arrived;
  const search = expenses.getByLabel("Ausgaben durchsuchen");
  await search.focus();
  slow.release();
  await expect(receipts.getByLabel("Ausgabe für erster.pdf")).toBeVisible();
  await expect(receipts.getByLabel("Belegdateien auswählen")).toHaveCount(0);
  await expect(search).toBeFocused();
});

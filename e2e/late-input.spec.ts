import { expect, type Page, test } from "@playwright/test";
import {
  addText,
  approve,
  backToCase,
  chooseWay,
  createCase,
  headers,
  openApplication,
  pdf,
  section,
  setUp,
  waiveCosts,
} from "./application-steps.ts";
import { answer } from "./ask.ts";
import { addRecord } from "./design-steps.ts";
import { hold } from "./payment-steps.ts";
import { discardForm, openTab } from "./record-steps.ts";

// What someone types while the app saves, or while somebody else does, is not lost silently.

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await setUp(page);
});

for (const group of ["akten", "treffer"] as const) {
  test(`Geänderte Angaben unter ${group} fragen vor dem Verlassen nach`, async ({ page }) => {
    const id = await addRecord(page, group, "Sommerwerkstatt");
    await page.goto(`/${group}/${id}`);
    await openTab(page, "Angaben");
    await button(page, "Angaben bearbeiten").click();
    const name = page.getByLabel("Name der Förderung");
    await name.fill("Neue Werkstatt");
    await openTab(page, "Verlauf");
    await openTab(page, "Angaben");
    await expect(name).toHaveValue("Neue Werkstatt");
    await page
      .getByRole("navigation", { name: "Hauptnavigation" })
      .getByRole("link", { name: "Übersicht" })
      .click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await answer(page, false);
    await expect(name).toHaveValue("Neue Werkstatt");
  });
}

test("Was du beim Speichern der Angaben nachträgst, bleibt im Formular und lässt sich speichern", async ({
  page,
}) => {
  const id = await createCase(page, "Sommerwerkstatt");
  await page.goto(`/akten/${id}`);
  await openTab(page, "Angaben");
  await button(page, "Angaben bearbeiten").click();
  const field = page.getByLabel("Name der Förderung");
  await field.fill("Erster Stand");
  const slow = await hold(page, `**/api/akten/${id}`);
  await button(page, "Speichern").click();
  await slow.arrived;
  await field.fill("Zweiter Stand");
  slow.release();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Erster Stand");
  await expect(field).toHaveValue("Zweiter Stand");
  // The form knows the version it just stored.
  await page.unrouteAll({ behavior: "wait" });
  await button(page, "Speichern").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Zweiter Stand");
  await expect(field).toHaveCount(0);
});

test("Nach einem Konflikt zeigt die Akte den neuen Stand, und Getipptes bleibt stehen", async ({
  page,
}) => {
  const id = await createCase(page, "Werkstatt");
  const path = `/api/akten/${id}`;
  await page.goto(`/akten/${id}`);
  await openTab(page, "Angaben");
  await button(page, "Angaben bearbeiten").click();
  const name = page.getByLabel("Name der Förderung");
  await name.fill("Lokale Fassung");
  const { row } = await (await page.request.get(path)).json();
  const keys =
    "giver kind sourceUrl checkedAt deadlineState deadline amountState amountFromCents amountToCents rationale notes version";
  const stored = Object.fromEntries(keys.split(" ").map((key) => [key, row[key]]));
  const r = await page.request.put(path, { headers, data: { ...stored, name: "Fremde Fassung" } });
  expect(r.status()).toBe(200);
  await button(page, "Speichern").click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(name).toHaveValue("Lokale Fassung");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Fremde Fassung");
});

test("Ein beim Verwerfen ergänzter Grund bleibt lesbar", async ({ page }) => {
  const id = await addRecord(page, "akten", "Werkstatt");
  await page.goto(`/akten/${id}`);
  const form = await discardForm(page);
  const reason = form.getByRole("textbox", { name: "Grund" });
  await reason.fill("Zu spät");
  const slow = await hold(page, `**/api/akten/${id}/status`);
  await form.getByRole("button", { name: "Entwurf verwerfen" }).click();
  await slow.arrived;
  await reason.fill("Zu spät und kein Raum");
  slow.release();
  await expect(page.getByText("Dieser Entwurf ist verworfen")).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Zu spät und kein Raum");
});

test("Wer beim Speichern der Notiz weitergeht, behält den Fokus", async ({ page }) => {
  const id = await createCase(page, "Sommerwerkstatt");
  await page.goto(`/akten/${id}`);
  await button(page, "Notiz bearbeiten").click();
  await page.getByRole("textbox", { name: "Notizen" }).fill("Anrufen");
  const slow = await hold(page, `**/api/akten/${id}`);
  await button(page, "Notiz speichern").click();
  await slow.arrived;
  const next = button(page, "Neuer Eintrag");
  await next.focus();
  slow.release();
  await expect(section(page, "Notizen")).toContainText("Gespeichert.");
  await expect(next).toBeFocused();
});

test("Ein getipptes Aktenzeichen fragt vor dem Verlassen nach und hält nichts auf", async ({
  page,
}) => {
  await openApplication(page, await createCase(page, "Werkstatt"));
  await chooseWay(page, "post");
  await waiveCosts(page);
  await addText(page, "Ziel", "Imkern lernen");
  await approve(page);
  await page.getByLabel("Aktenzeichen (optional)").fill("ABC-42");
  await backToCase(page, "Werkstatt").click();
  await answer(page, false);
  await expect(page.getByLabel("Aktenzeichen (optional)")).toHaveValue("ABC-42");
  await expect(page.getByText("ungespeicherte")).toHaveCount(0);
  await button(page, "Antrag als eingereicht speichern").click();
  await expect(page.getByLabel("Aktenzeichen (optional)")).toHaveCount(0);
  await backToCase(page, "Werkstatt").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Werkstatt");
});

test("Eine zweite Datei zum Bescheid bleibt gewählt, während die erste hochlädt", async ({
  page,
}) => {
  const id = await addRecord(page, "akten", "Sommerfonds", { status: "bewilligt" });
  await page.goto(`/akten/${id}`);
  await openTab(page, "Bescheid");
  const area = section(page, "Bescheid");
  await area.getByRole("button", { name: "Datei zum Bescheid hochladen" }).click();
  const field = area.getByLabel("Datei auswählen");
  const choose = (name: string) =>
    field.setInputFiles({ name, mimeType: "application/pdf", buffer: pdf(name) });
  await choose("eins.pdf");
  const slow = await hold(page, `**/api/akten/${id}/bescheid/datei`);
  await area.getByRole("button", { name: "Hochladen" }).click();
  await slow.arrived;
  await choose("zwei.pdf");
  slow.release();
  await expect(area.getByRole("link", { name: "eins.pdf" })).toBeVisible();
  await expect(area.getByText("Gespeichert.", { exact: true })).toBeVisible();
  await expect(field).toHaveValue(/zwei\.pdf$/);
});

test("Eine neue Akte nimmt während des Anlegens keine Eingabe an", async ({ page }) => {
  await page.goto("/akten/neu");
  const form = page.getByRole("main");
  await form.locator("[name=name]").fill("Neue Akte");
  await form.locator("[name=giver]").fill("Beispielstiftung");
  await form.locator("[name=kind]").selectOption("Stiftung");
  const slow = await hold(page, "**/api/akten");
  await button(page, "Speichern").click();
  await slow.arrived;
  // The page moves on to the new case, and later input would be gone with it.
  await expect(form.locator("[name=notes]")).toBeDisabled();
  slow.release();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Neue Akte");
});

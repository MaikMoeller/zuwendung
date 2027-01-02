import { expect, type Page, test } from "@playwright/test";
import {
  addText,
  approve,
  chooseWay,
  createCase,
  openApplication,
  openPart,
  openPoints,
  section,
  setUp,
  waiveCosts,
} from "./application-steps.ts";
import { answer } from "./ask.ts";
import { axe } from "./axe.ts";
import { addRecord, fillWithLongNames, tooSmall } from "./design-steps.ts";

const phone = { width: 390, height: 844 };
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const parts = (page: Page) => page.getByRole("navigation", { name: "Abschnitte" });
const wayBack = (page: Page) =>
  page.getByRole("banner").getByRole("link", { name: "Antrag", exact: true });
const subject = (page: Page) => section(page, "Anschreiben").getByLabel("Betreff");

test("Eingaben überstehen den Wechsel des Abschnitts", async ({ page }) => {
  await setUp(page);
  await openApplication(page, await createCase(page, "Sommerwerkstatt"));
  await chooseWay(page, "email", "foerderung@example.invalid");
  await subject(page).fill("Noch nicht gespeichert");
  await openPart(page, "Fragen");
  await expect(subject(page)).toBeHidden();
  const questions = section(page, "Fragen");
  await questions.getByRole("button", { name: "Neue Frage" }).click();
  await questions.getByLabel("Neue Frage").fill("Wer hilft mit?");

  await openPart(page, "Weg und Anschreiben");
  await expect(subject(page)).toHaveValue("Noch nicht gespeichert");
  await openPart(page, "Fragen");
  await expect(questions.getByLabel("Neue Frage")).toHaveValue("Wer hilft mit?");
  await openPart(page, "Prüfen und freigeben");
  await expect(section(page, "Vorschau und Freigabe")).toContainText(
    "Betroffen: Betreff, Neue Frage",
  );
  await expect(
    section(page, "Vorschau und Freigabe")
      .getByRole("heading", { name: "Anschreiben" })
      .locator("+ p"),
  ).toHaveText("Unklar");
  await openPart(page, "Fragen");
  await questions.getByRole("button", { name: "Abbrechen" }).click();
  await answer(page, true, "nicht gespeichert");
  await expect(questions.getByRole("button", { name: "Neue Frage" })).toBeFocused();
  await questions.getByRole("button", { name: "Neue Frage" }).click();
  await expect(questions.getByLabel("Neue Frage")).toHaveValue("");

  // On a phone each part is a view of its own, and the way back leads to the overview first.
  await page.setViewportSize(phone);
  await expect(parts(page)).toBeHidden();
  await wayBack(page).click();
  await expect(parts(page).getByRole("link", { name: /^Fragen/ })).toBeFocused();
  await expect(questions).toBeHidden();
  await parts(page)
    .getByRole("link", { name: /^Weg und/ })
    .click();
  await expect(section(page, "Weg der Einreichung").getByRole("heading")).toBeFocused();
  await expect(subject(page)).toHaveValue("Noch nicht gespeichert");
});

test("Die Freigabe wird erst nach Rückfrage zurückgenommen", async ({ page }) => {
  await setUp(page);
  await openApplication(page, await createCase(page, "Sommerwerkstatt"));
  await chooseWay(page, "post");
  await addText(page, "Ziel", "Wir bauen Nistkästen.");
  await waiveCosts(page);
  await openPart(page, "Prüfen und freigeben");
  const preview = section(page, "Vorschau und Freigabe");
  await expect(preview).toContainText("Mit der Freigabe wird noch nichts gesendet");
  await approve(page);
  await expect(parts(page).getByRole("link", { name: /^Prüfen und/ })).toContainText("Freigegeben");
  const revoke = preview.getByRole("button", { name: "Freigabe zurücknehmen" });

  await revoke.click();
  await answer(page, false, "erst nach einer neuen Freigabe");
  await expect(preview.getByText(/^Freigegeben von/)).toBeVisible();
  await page.reload();
  await expect(preview.getByText(/^Freigegeben von/)).toBeVisible();

  await revoke.click();
  await answer(page, true);
  await expect(preview.getByRole("status")).toHaveText("Freigabe zurückgenommen.");
  await expect(preview.getByText("Dieser Stand ist noch nicht freigegeben.")).toBeVisible();
});

for (const [name, size] of [
  ["am Handy", phone],
  ["am PC", { width: 1280, height: 900 }],
] as const)
  test(`Ein offener Punkt führt ${name} zu seiner Stelle`, async ({ page }) => {
    await setUp(page);
    await openApplication(page, await createCase(page, "Sommerwerkstatt"));
    await chooseWay(page, "email", "foerderung@example.invalid");
    await openPart(page, "Fragen");
    const questions = section(page, "Fragen");
    await questions.getByRole("button", { name: "Neue Frage" }).click();
    await questions.getByLabel("Neue Frage").fill("Wer hilft mit?");
    await questions.getByRole("button", { name: "Frage festhalten" }).click();
    await expect(questions.getByRole("form", { name: "Wer hilft mit?" })).toBeVisible();
    await page.setViewportSize(size);
    if (name === "am Handy") await wayBack(page).click();
    await openPoints(page)
      .getByRole("link", { name: /Kosten/ })
      .click();
    const costs = section(page, "Kosten und Finanzierung");
    await expect(costs.getByRole("heading", { level: 2 })).toBeFocused();
    await expect(costs.getByRole("heading", { level: 2 })).toBeInViewport();
    await expect(section(page, "Weg der Einreichung")).toBeHidden();
    if (name === "am Handy") await wayBack(page).click();
    await openPoints(page)
      .getByRole("link", { name: /Anschreiben/ })
      .click();
    await expect(section(page, "Weg der Einreichung").getByRole("heading")).toBeFocused();
    await expect(section(page, "Anschreiben")).toBeVisible();
    if (name === "am Handy") await wayBack(page).click();
    await openPoints(page)
      .getByRole("link", { name: /^Offene Frage/ })
      .click();
    const question = section(page, "Fragen").getByText("Wer hilft mit?");
    await expect(question).toBeFocused();
    await expect(question).toBeInViewport();
  });

test("Mit langen Namen passen alle Abschnitte auf 360 px", async ({ page }) => {
  const records = await fillWithLongNames(page);
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of records.filter((entry) => /antrag|bericht/.test(entry))) {
    await page.goto(path);
    const links = parts(page).getByRole("link");
    await expect(links.first()).toBeVisible();
    await axe(page);
    const count = await links.count();
    for (const index of Array(count).keys()) {
      await links.nth(index).click();
      await expect(parts(page)).toBeHidden();
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width, page.url()).toBeLessThanOrEqual(360);
      expect(await tooSmall(page.getByRole("main")), page.url()).toEqual([]);
      await axe(page);
      await page.goBack();
      await expect(links.first()).toBeVisible();
    }
  }
});

test("Die abgelaufene Frist steht am Handy auch neben der Freigabe", async ({ page }) => {
  await setUp(page);
  const id = await addRecord(page, "akten", "Werkstatt", {
    deadlineState: "bekannt",
    deadline: "2020-03-01",
  });
  await openApplication(page, id);
  await chooseWay(page, "post");
  await waiveCosts(page);
  await addText(page, "Ziel", "Imkern lernen");
  await openPart(page, "Prüfen und freigeben");
  const hint = page.getByText("Die Frist ist abgelaufen.", { exact: true });
  await expect(hint).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const release = button(page, "Diesen Stand freigeben");
  await expect(release).toBeVisible();
  await expect(release).toHaveAttribute("aria-disabled", "false");
  await expect(hint).toBeVisible({ timeout: 1000 });
});

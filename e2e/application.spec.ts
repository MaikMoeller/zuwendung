import { expect, type Page, test } from "@playwright/test";
import {
  addText,
  approve,
  backToCase,
  chooseWay,
  createCase,
  mails,
  openApplication,
  openPart,
  openPoints,
  pdf,
  press,
  section,
  send,
  setUp,
  waiveCosts,
  writeCover,
} from "./application-steps.ts";
import { answer } from "./ask.ts";
import { axe } from "./axe.ts";
import { closeCase, nextStep, openTab } from "./record-steps.ts";

const writeCosts = async (page: Page) => {
  await openPart(page, "Kosten und Finanzierung");
  const costs = section(page, "Kosten und Finanzierung");
  const add = costs.getByRole("button", { name: "Position hinzufügen" });
  for (const [number, kind, label] of [
    [1, "ausgabe", "Material"],
    [2, "foerderung", "Zuschuss"],
  ] as const) {
    await add.click();
    const row = costs.getByRole("group", { name: "Neue Position" });
    await expect(row.getByRole("combobox", { name: "Art" })).toBeFocused();
    await row.getByRole("combobox", { name: "Art" }).selectOption(kind);
    await row.getByLabel("Bezeichnung").fill(label);
    await row.getByLabel("Betrag (Euro)").fill("1.234,56");
    await add.click();
    await expect(costs.getByRole("status")).toHaveText("Gespeichert.");
    await expect(row).toHaveCount(0);
    await expect(add).toBeFocused();
    await expect(
      costs.getByRole("group", { name: `Position ${number}` }).getByLabel("Bezeichnung"),
    ).toHaveValue(label);
  }
  await expect(costs.getByText("Ausgeglichen.", { exact: true })).toBeVisible();
  await press(costs.getByRole("button", { name: "Kostenplan speichern" }));
  await expect(costs.getByRole("status")).toHaveText("Gespeichert.");
};

const uploadDocument = async (page: Page) => {
  await page.getByRole("link", { name: "Vereinsunterlagen", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Vereinsunterlagen" })).toBeVisible();
  const upload = section(page, "Unterlage hochladen");
  await upload.getByRole("button", { name: "Unterlage hochladen" }).click();
  await upload.getByLabel("Datei").setInputFiles({
    name: "kaputt.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("kein PDF"),
  });
  await upload.getByRole("button", { name: "Hochladen" }).click();
  await expect(upload.getByRole("alert")).toContainText("beschädigt");
  await upload.getByLabel("Datei").setInputFiles({
    name: "bescheid.pdf",
    mimeType: "application/pdf",
    buffer: pdf("erfundenes Beispiel"),
  });
  await upload.getByRole("button", { name: "Hochladen" }).click();
  await expect(upload.getByRole("status")).toHaveText("Unterlage hochgeladen.");
  const stored = section(page, "Hinterlegte Unterlagen");
  const edit = stored.getByRole("button", { name: "Gültigkeit ändern" });
  await edit.click();
  await stored.getByLabel("bescheid.pdf gültig bis").fill("2099-12-31");
  await stored.getByRole("button", { name: "Datum speichern" }).click();
  await expect(edit).toBeFocused();
  await expect(stored.getByText(/Gültig bis/).first()).toBeVisible();
  const download = page.waitForEvent("download");
  await stored.getByRole("link", { name: "bescheid.pdf" }).click();
  expect((await download).suggestedFilename()).toBe("bescheid.pdf");
  await axe(page);
};

const attach = async (page: Page) => {
  await openPart(page, "Anlagen");
  const files = section(page, "Anlagen");
  const add = files.getByRole("button", { name: "Anlage hinzufügen" });
  await add.click();
  await files
    .getByRole("combobox", { name: "Aus den Vereinsunterlagen" })
    .selectOption({ index: 1 });
  await files.getByRole("button", { name: "Unterlage anhängen" }).click();
  await expect(files.getByRole("link", { name: "bescheid.pdf" })).toBeVisible();
  await expect(add).toBeFocused();
  await add.click();
  await files.getByLabel("Datei").setInputFiles({
    name: "plan.pdf",
    mimeType: "application/pdf",
    buffer: pdf("zweites Beispiel"),
  });
  await files.getByRole("button", { name: "Hochladen" }).click();
  await expect(files.getByRole("link", { name: "plan.pdf" })).toBeVisible();
  await files.getByRole("button", { name: "plan.pdf entfernen" }).click();
  await answer(page, true);
  await expect(files.getByRole("link", { name: "plan.pdf" })).toBeHidden();
  await expect(files.getByRole("heading", { name: "Anlagen" })).toBeFocused();
};

const answerQuestion = async (page: Page) => {
  await openPart(page, "Fragen");
  const questions = section(page, "Fragen");
  const add = questions.getByRole("button", { name: "Neue Frage" });
  await add.click();
  await questions.getByLabel("Neue Frage").fill("Wie viele Plätze gibt es?");
  await questions.getByRole("button", { name: "Frage festhalten" }).click();
  await expect(openPoints(page).getByRole("link", { name: /^Offene Frage/ })).toBeVisible();
  await expect(add).toBeFocused();
  await questions.getByRole("textbox", { name: "Antwort", exact: true }).fill("Zwölf.");
  await questions.getByRole("button", { name: "Als beantwortet speichern" }).click();
  await expect(questions.getByText("Beantwortet", { exact: true })).toBeVisible();
};

test("Antrag schreiben, freigeben, ändern, neu freigeben und senden", async ({ page }) => {
  await setUp(page);
  const id = await createCase(page, "Sommerwerkstatt");
  await uploadDocument(page);
  await openApplication(page, id);
  await axe(page);

  await test.step("Schreiben", async () => {
    await chooseWay(page, "email", "foerderung@example.invalid");
    await writeCover(page);
    await addText(page, "Ziel", "Wir bauen Nistkästen.");
    await addText(page, "Ablauf", "Drei Nachmittage.");
    const flow = page.getByRole("form", { name: "Ablauf" });
    await flow.getByRole("button", { name: "Nach oben" }).click();
    await expect(
      section(page, "Antragstexte").getByRole("heading", { level: 3 }).first(),
    ).toHaveText("Ablauf");
    await expect(flow.getByRole("button", { name: "Nach oben" })).toBeFocused();
    await writeCosts(page);
    await answerQuestion(page);
    await attach(page);
    await axe(page);
  });

  await test.step("Freigeben, ändern und gesperrtes Senden", async () => {
    await approve(page);
    await openPart(page, "Antragstexte");
    const goal = page.getByRole("form", { name: "Ziel" });
    await goal
      .getByRole("textbox", { name: "Text", exact: true })
      .fill("Wir bauen zwölf Nistkästen.");
    await press(goal.getByRole("button", { name: "Text speichern" }));
    await expect(goal.getByRole("status")).toContainText("Die Freigabe ist erloschen.");
    await openPart(page, "Prüfen und freigeben");
    const button = section(page, "Versand").getByRole("button", { name: "Antrag senden" });
    await expect(button).toHaveAttribute("aria-disabled", "true");
    // The button is only marked as unavailable, so a press must do nothing.
    await button.click({ force: true });
    expect(await mails(page)).toEqual([]);
    await axe(page);
  });

  await test.step("Neu freigeben und senden", async () => {
    await approve(page);
    await send(page);
    const dispatch = section(page, "Versand");
    await expect(dispatch.getByRole("status")).toHaveText("Der Antrag wurde gesendet.");
    await expect(dispatch.getByRole("heading", { name: "Versand" })).toBeFocused();
    await expect(dispatch.getByText(/^Gesendet am/)).toBeVisible();
    expect(await mails(page)).toContain("foerderung@example.invalid");
    await expect(section(page, "Freigegebene Fassung")).toContainText("zwölf Nistkästen");
    await axe(page);
  });

  await test.step("Akte nach dem Einreichen", async () => {
    await backToCase(page, "Sommerwerkstatt").click();
    await expect(page.getByRole("button", { name: "Als bewilligt markieren" })).toBeVisible();
    await openTab(page, "Verlauf");
    await expect(page.getByText("E-Mail gesendet")).toBeVisible();
    await expect(page.getByText("Antrag freigegeben").first()).toBeVisible();
    await axe(page);
    await page.getByRole("button", { name: "Als bewilligt markieren" }).click();
    await expect(nextStep(page)).toContainText("Pflichten aus dem Bescheid eintragen");
    await closeCase(page, "nicht zurücksetzen");
    await expect(nextStep(page)).toContainText("Diese Akte ist abgeschlossen");
  });
});

test("Der Wechsel weg von E-Mail löscht das Anschreiben erst nach Rückfrage", async ({ page }) => {
  await setUp(page);
  await openApplication(page, await createCase(page, "Frühlingswerkstatt"));
  await chooseWay(page, "email", "foerderung@example.invalid");
  await writeCover(page);
  const way = section(page, "Weg der Einreichung");
  await way.getByRole("combobox", { name: "Weg", exact: true }).selectOption("post");
  const save = way.getByRole("button", { name: "Weg speichern" });

  await save.click();
  await answer(page, false, "Anschreiben");
  await page.reload();
  await expect(section(page, "Anschreiben").getByLabel("Betreff")).toHaveValue(
    "Antrag Sommerwerkstatt",
  );

  await way.getByRole("combobox", { name: "Weg", exact: true }).selectOption("post");
  await save.click();
  await answer(page, true);
  await expect(section(page, "Anschreiben")).toBeHidden();
  await expect(save).toBeFocused();
});

test("Unklarer Versand lässt sich klären", async ({ page }) => {
  await setUp(page);
  await openApplication(page, await createCase(page, "Herbstwerkstatt"));
  await chooseWay(page, "email", "unklar@example.invalid");
  await writeCover(page);
  await addText(page, "Ziel", "Wir pflanzen Hecken.");
  await waiveCosts(page);
  await approve(page);
  await send(page);
  const dispatch = section(page, "Versand");
  await expect(dispatch.getByRole("button", { name: "Ist nicht angekommen" })).toBeVisible();
  await expect(section(page, "Vorschau und Freigabe")).toBeHidden();
  await axe(page);
  await dispatch.getByRole("button", { name: "Ist nicht angekommen" }).click();
  await answer(page, true);
  await expect(dispatch.getByRole("status")).toContainText("ist nicht angekommen");
  await expect(dispatch.getByText(/Es ging nichts raus/)).toHaveCount(0);
  await expect(dispatch.getByRole("button", { name: "Antrag senden" })).toBeVisible();
  await axe(page);

  // A new version has not been sent yet, so it does not inherit the old result.
  await addText(page, "Ablauf", "Zwei Nachmittage.");
  await approve(page);
  await expect(dispatch.getByRole("button", { name: "Antrag senden" })).toBeEnabled();
  await expect(dispatch.getByText(/nicht angekommen|gescheitert/)).toHaveCount(0);
});

test("Paket für ein Portal kopieren und einreichen", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await setUp(page);
  const id = await createCase(page, "Winterwerkstatt");
  await openApplication(page, id);
  await chooseWay(page, "portal", "https://portal.example.invalid/antrag");
  await addText(page, "Ziel", "<b>Kein HTML</b>\nZweite Zeile.");
  await waiveCosts(page);
  await approve(page);
  const packet = section(page, "Paket zum Einreichen");
  await press(packet.getByRole("button", { name: "Ziel kopieren" }));
  await expect(packet.getByText("Ziel kopiert.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("<b>Kein HTML</b>");
  await expect(packet.locator("b")).toHaveCount(0);
  await axe(page);
  await packet.getByLabel("Aktenzeichen (optional)").fill("BSP-7");
  await packet.getByRole("button", { name: "Antrag als eingereicht speichern" }).click();
  const submitted = section(page, "Eingereichte Fassung");
  await expect(submitted.getByText(/^Eingereicht am/)).toBeVisible();
  await expect(submitted.getByText("Aktenzeichen: BSP-7")).toBeVisible();
  await expect(submitted.getByRole("heading", { name: "Eingereichte Fassung" })).toBeFocused();
  await axe(page);
});

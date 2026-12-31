import { expect, type Page, test } from "@playwright/test";
import {
  addText,
  approve,
  chooseWay,
  createCase,
  headers,
  mails,
  openApplication,
  pdf,
  press,
  section,
  send,
  setUp,
  waiveCosts,
  writeCover,
} from "./application-steps.ts";
import { axe } from "./axe.ts";

const prepare = async (page: Page) => {
  await setUp(page);
  const id = await createCase(page, "Sommerwerkstatt");
  await openApplication(page, id);
  await chooseWay(page, "email", "foerderung@example.invalid");
  await writeCover(page);
  await addText(page, "Ziel", "Erste Fassung.");
  await waiveCosts(page);
  return `/api/akten/${id}/antrag`;
};

/** Stores a text past the open page, like a second person would. */
const writeElsewhere = async (page: Page, base: string, text: string) => {
  const draft = await (await page.request.get(base)).json();
  const [{ id: textId, heading, instruction, limit }] = draft.texts;
  const data = { version: draft.version, textId, heading, instruction, limit, text };
  expect((await page.request.put(`${base}/texte`, { headers, data })).status()).toBe(200);
};
const storedText = async (page: Page, base: string) =>
  (await (await page.request.get(base)).json()).texts[0].text;

const goal = (page: Page) => page.getByRole("form", { name: "Ziel" });
const goalText = (page: Page) => goal(page).getByRole("textbox", { name: "Text", exact: true });

test("Die Vorschau zeigt immer die Fassung, die gesendet wird", async ({ page }) => {
  const base = await prepare(page);
  await approve(page);
  const state = { changed: false };
  await page.route(`**${base}/paket`, async (route) => {
    if (!state.changed) {
      state.changed = true;
      await writeElsewhere(page, base, "Zweite Fassung.");
      const { checksum } = await (await page.request.get(`${base}/vorschau`)).json();
      const data = { checksum };
      expect((await page.request.post(`${base}/freigabe`, { headers, data })).status()).toBe(200);
    }
    await route.continue();
  });
  await page.reload();
  const preview = section(page, "Vorschau und Freigabe");
  await expect(preview.getByText(/^Freigegeben von/)).toBeVisible();
  await expect(preview).toContainText("Zweite Fassung.");
  await expect(preview).not.toContainText("Erste Fassung.");
  await expect(goalText(page)).toHaveValue("Zweite Fassung.");
});

test("Eine fremde Änderung wird nicht still überschrieben", async ({ page }) => {
  const base = await prepare(page);
  const save = goal(page).getByRole("button", { name: "Text speichern" });
  await goalText(page).fill("Meine Fassung.");
  await writeElsewhere(page, base, "Fremde Fassung.");
  await save.click();
  await expect(goal(page).getByText("Fremde Fassung.")).toBeVisible();
  await expect(goalText(page)).toHaveValue("Meine Fassung.");
  await axe(page);
  await save.click();
  await expect(goal(page).getByRole("alert")).toContainText("Entscheide");
  expect(await storedText(page, base)).toBe("Fremde Fassung.");

  await goal(page).getByRole("button", { name: "Meine Eingabe behalten" }).click();
  await expect(page.getByRole("heading", { level: 3, name: "Ziel" })).toBeFocused();
  await press(save);
  await expect(goal(page).getByRole("status")).toHaveText("Gespeichert.");
  expect(await storedText(page, base)).toBe("Meine Fassung.");

  await goalText(page).fill("Noch eine Fassung.");
  await writeElsewhere(page, base, "Wieder fremd.");
  await save.click();
  await goal(page).getByRole("button", { name: "Gespeicherten Stand übernehmen" }).click();
  await expect(goalText(page)).toHaveValue("Wieder fremd.");
  await expect(goal(page).getByText("Ungespeicherte Eingaben.")).toHaveCount(0);
});

test("Ungespeicherte Eingaben sperren Freigabe und Versand", async ({ page }) => {
  await prepare(page);
  const cover = section(page, "Anschreiben");
  const preview = section(page, "Vorschau und Freigabe");
  const button = preview.getByRole("button", { name: "Diesen Stand freigeben" });
  await cover.getByLabel("Betreff").fill("Neuer Betreff");
  await expect(cover.getByText("Ungespeicherte Eingaben.")).toBeVisible();
  await expect(button).toHaveAttribute("aria-disabled", "true");
  await button.click({ force: true });
  await expect(preview.getByRole("alert")).toContainText("noch nicht gespeichert");
  await axe(page);
  page.once("dialog", (dialog) => void dialog.accept());
  await preview.getByRole("button", { name: "Ungespeicherte Eingaben verwerfen" }).click();
  await expect(cover.getByLabel("Betreff")).toHaveValue("Antrag Sommerwerkstatt");
  await expect(preview.getByRole("heading", { name: "Vorschau und Freigabe" })).toBeFocused();
  await approve(page);

  const dispatch = section(page, "Versand");
  const sendButton = dispatch.getByRole("button", { name: "Antrag senden" });
  const file = section(page, "Anlagen").getByLabel("Datei");
  await file.setInputFiles({ name: "plan.pdf", mimeType: "application/pdf", buffer: pdf("Plan") });
  await expect(sendButton).toHaveAttribute("aria-disabled", "true");
  await sendButton.click({ force: true });
  await expect(dispatch.getByRole("alert")).toContainText("noch nicht gespeichert");
  expect(await mails(page)).toEqual([]);
  page.once("dialog", (dialog) => void dialog.accept());
  await preview.getByRole("button", { name: "Ungespeicherte Eingaben verwerfen" }).click();
  await expect(file).toHaveValue("");
  await expect(sendButton).toBeEnabled();
});

test("Nach verlorener Antwort zählt der gespeicherte Stand", async ({ page }) => {
  const base = await prepare(page);
  await approve(page);
  await page.route(`**${base}/versand`, async (route) => {
    await route.fetch();
    await route.abort();
  });
  await send(page);
  const dispatch = section(page, "Versand");
  await expect(dispatch.getByRole("status")).toHaveText("Der Antrag wurde gesendet.");
  await expect(dispatch.getByRole("alert")).toHaveCount(0);
});

test("Ein laufendes Hochladen lässt die nächste Auswahl stehen", async ({ page }) => {
  await setUp(page);
  await page.goto("/vereinsunterlagen");
  const upload = section(page, "Unterlage hochladen");
  const release = Promise.withResolvers<void>();
  await page.route("**/api/vereinsunterlagen", async (route) => {
    if (route.request().method() === "POST") await release.promise;
    await route.continue();
  });
  const pick = (name: string) =>
    upload
      .getByLabel("Datei")
      .setInputFiles({ name, mimeType: "application/pdf", buffer: pdf(name) });
  await pick("erste.pdf");
  await upload.getByRole("button", { name: "Hochladen" }).click();
  await pick("zweite.pdf");
  release.resolve();
  await expect(upload.getByRole("status")).toHaveText("Unterlage hochgeladen.");
  await expect(upload.getByLabel("Datei")).toHaveValue(/zweite\.pdf$/);
});

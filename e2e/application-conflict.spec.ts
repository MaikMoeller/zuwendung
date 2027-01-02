import { expect, type Page, test } from "@playwright/test";
import {
  addText,
  approve,
  backToCase,
  chooseWay,
  createCase,
  headers,
  mails,
  openApplication,
  openPart,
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
  await openPart(page, "Antragstexte");
  await expect(goalText(page)).toHaveValue("Zweite Fassung.");
});

test("Eine fremde Änderung wird nicht still überschrieben", async ({ page }) => {
  const base = await prepare(page);
  await openPart(page, "Antragstexte");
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
  await openPart(page, "Weg und Anschreiben");
  await cover.getByLabel("Betreff").fill("Neuer Betreff");
  await expect(cover.getByText("Ungespeicherte Eingaben.")).toBeVisible();
  await openPart(page, "Prüfen und freigeben");
  await expect(button).toHaveAttribute("aria-disabled", "true");
  await button.click({ force: true });
  await expect(preview.getByRole("alert")).toContainText("noch nicht gespeichert");
  await axe(page);
  await preview.getByRole("button", { name: "Ungespeicherte Eingaben verwerfen" }).click();
  await answer(page, true);
  await expect(preview.getByRole("heading", { name: "Vorschau und Freigabe" })).toBeFocused();
  await openPart(page, "Weg und Anschreiben");
  await expect(cover.getByLabel("Betreff")).toHaveValue("Antrag Sommerwerkstatt");
  await approve(page);

  const dispatch = section(page, "Versand");
  const sendButton = dispatch.getByRole("button", { name: "Antrag senden" });
  await openPart(page, "Anlagen");
  await section(page, "Anlagen").getByRole("button", { name: "Anlage hinzufügen" }).click();
  const file = section(page, "Anlagen").getByLabel("Datei");
  await file.setInputFiles({ name: "plan.pdf", mimeType: "application/pdf", buffer: pdf("Plan") });
  await openPart(page, "Prüfen und freigeben");
  await expect(sendButton).toHaveAttribute("aria-disabled", "true");
  await sendButton.click({ force: true });
  await expect(dispatch.getByRole("alert")).toContainText("noch nicht gespeichert");
  expect(await mails(page)).toEqual([]);
  await preview.getByRole("button", { name: "Ungespeicherte Eingaben verwerfen" }).click();
  await answer(page, true);
  await expect(sendButton).toBeEnabled();
  await openPart(page, "Anlagen");
  await expect(file).toHaveValue("");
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
  await upload.getByRole("button", { name: "Unterlage hochladen" }).click();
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

const rescued = (page: Page) => section(page, "Übrig gebliebene Eingaben");
test("Eingaben in einem fremd gelöschten Text bleiben erhalten", async ({ page }) => {
  const base = await prepare(page);
  await openPart(page, "Antragstexte");
  await goalText(page).fill("Meine lange Fassung.");
  const draft = await (await page.request.get(base)).json();
  const data = { version: draft.version };
  const path = `${base}/texte/${draft.texts[0].id}`;
  expect((await page.request.delete(path, { headers, data })).status()).toBe(200);
  await goal(page).getByRole("button", { name: "Text speichern" }).click();
  await expect(goal(page)).toHaveCount(0);
  await expect(rescued(page)).toContainText("Meine lange Fassung.");
  await axe(page);
  await openPart(page, "Prüfen und freigeben");
  const approval = section(page, "Vorschau und Freigabe");
  const button = approval.getByRole("button", { name: "Diesen Stand freigeben" });
  await expect(button).toHaveAttribute("aria-disabled", "true");
  await rescued(page).getByRole("button", { name: "Übrig gebliebene Eingaben verwerfen" }).click();
  await answer(page, true);
  await expect(rescued(page)).toHaveCount(0);
});

test("Auch Leerzeilen am Ende zählen als Änderung", async ({ page }) => {
  const base = await prepare(page);
  await openPart(page, "Antragstexte");
  await goalText(page).fill("Erste Fassung.\n");
  await expect(goal(page).getByText("Ungespeicherte Eingaben.")).toBeVisible();
  await openPart(page, "Prüfen und freigeben");
  const button = section(page, "Vorschau und Freigabe").getByRole("button", {
    name: "Diesen Stand freigeben",
  });
  await expect(button).toHaveAttribute("aria-disabled", "true");
  await writeElsewhere(page, base, "Erste Fassung.\n\n");
  await openPart(page, "Antragstexte");
  await goalText(page).fill("Meine Fassung.");
  await goal(page).getByRole("button", { name: "Text speichern" }).click();
  await expect(goal(page).getByText(/Jemand hat hier inzwischen/)).toBeVisible();
  expect(await storedText(page, base)).toBe("Erste Fassung.\n\n");
});

test("Ein Fehler beim Neuladen verdrängt keine Eingaben", async ({ page }) => {
  const base = await prepare(page);
  await openPart(page, "Weg und Anschreiben");
  const subject = section(page, "Anschreiben").getByLabel("Betreff");
  await subject.fill("Mein neuer Betreff");
  await page.route(`**${base}/vorschau`, (route) => route.abort());
  await openPart(page, "Antragstexte");
  await goalText(page).fill("Zweite Fassung.");
  await goal(page).getByRole("button", { name: "Text speichern" }).click();
  await expect(goal(page).getByRole("alert")).toContainText("ließ sich nicht laden");
  await expect(goalText(page)).toHaveValue("Zweite Fassung.");
  await openPart(page, "Weg und Anschreiben");
  await expect(subject).toHaveValue("Mein neuer Betreff");
  await axe(page);
  await page.unroute(`**${base}/vorschau`);
  await page.getByRole("button", { name: "Stand neu laden" }).click();
  await expect(page.getByRole("button", { name: "Stand neu laden" })).toHaveCount(0);
  await openPart(page, "Antragstexte");
  await expect(goal(page).getByText("Ungespeicherte Eingaben.")).toHaveCount(0);
  await expect(goalText(page)).toHaveValue("Zweite Fassung.");
  await openPart(page, "Weg und Anschreiben");
  await expect(subject).toHaveValue("Mein neuer Betreff");
});

test("Verlassen mit ungespeicherten Eingaben fragt nach", async ({ page }) => {
  await prepare(page);
  await openPart(page, "Antragstexte");
  const back = backToCase(page, "Sommerwerkstatt");
  await goalText(page).fill("Noch nicht gespeichert.");
  const asked: string[] = [];
  await back.click();
  await answer(page, false);
  await expect(goalText(page)).toHaveValue("Noch nicht gespeichert.");
  page.once("dialog", (dialog) => {
    asked.push(dialog.type());
    void dialog.accept();
  });
  await page.reload();
  await expect(goalText(page)).toHaveValue("Erste Fassung.");
  expect(asked).toEqual(["beforeunload"]);
  await goalText(page).fill("Wieder nicht gespeichert.");
  await back.click();
  await answer(page, true);
  await expect(page.getByRole("heading", { level: 1, name: "Sommerwerkstatt" })).toBeVisible();
  await page.getByRole("link", { name: "Antrag öffnen" }).click();
  await openPart(page, "Antragstexte");
  await goalText(page).fill("Noch ein Versuch.");
  await page.evaluate(() => history.back());
  await answer(page, false);
  await expect(goalText(page)).toHaveValue("Noch ein Versuch.");
  await expect(page).toHaveURL(/\/antrag\?bereich=texte$/);
});

test("Während des Versands Getipptes bleibt erhalten", async ({ page }) => {
  const base = await prepare(page);
  await approve(page);
  const release = Promise.withResolvers<void>();
  await page.route(`**${base}/versand`, async (route) => {
    await release.promise;
    await route.continue();
  });
  await send(page);
  const dispatch = section(page, "Versand");
  await expect(dispatch.getByRole("status")).toHaveText("Der Antrag wird gesendet …");
  await openPart(page, "Antragstexte");
  await goalText(page).fill("Nachtrag beim Warten.");
  release.resolve();
  await expect(dispatch.getByRole("status")).toHaveText("Der Antrag wurde gesendet.");
  await expect(rescued(page)).toContainText("Nachtrag beim Warten.");
  await expect(rescued(page).getByRole("heading")).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: /^Übrig gebliebene/ })).toHaveCount(1);
});

test("Die Meldung zum Versand folgt dem gespeicherten Stand", async ({ page }) => {
  const base = await prepare(page);
  await approve(page);
  await page.route(`**${base}/versand`, async (route) => {
    await route.fetch();
    await route.abort();
  });
  const slow = { pending: true };
  await page.route(`**${base}`, async (route) => {
    const response = await route.fetch();
    const draft = await response.json();
    if (!slow.pending || !draft.submission) return route.fulfill({ response });
    const submission = { ...draft.submission, status: "sending", submittedAt: null };
    return route.fulfill({ response, json: { ...draft, status: "entwurf", submission } });
  });
  await send(page);
  const dispatch = section(page, "Versand");
  const reload = dispatch.getByRole("button", { name: "Stand neu laden" });
  await expect(reload).toBeVisible();
  await expect(dispatch.getByText("Der Antrag wird gesendet …")).toHaveCount(1);
  slow.pending = false;
  await reload.click();
  await expect(dispatch.getByText(/^Gesendet am/)).toBeVisible();
  await expect(dispatch.getByText("Der Antrag wird gesendet …")).toHaveCount(0);
});

test("Ein inzwischen geklärter Versand zeigt nur den gespeicherten Stand", async ({ page }) => {
  const base = await prepare(page);
  await approve(page);
  await page.route(`**${base}/versand`, async (route) => {
    const response = await route.fetch();
    const { submission } = await response.json();
    await route.fulfill({ response, json: { submission: { ...submission, status: "uncertain" } } });
  });
  await send(page);
  const dispatch = section(page, "Versand");
  await expect(dispatch.getByText(/^Gesendet am/)).toBeVisible();
  await expect(dispatch.getByRole("status")).toHaveText("Der Antrag wurde gesendet.");
  await expect(dispatch.getByText(/unklar/)).toHaveCount(0);
});

test("Beim Entfernen ist der Text gesperrt, bis das Ergebnis da ist", async ({ page }) => {
  const base = await prepare(page);
  const release = Promise.withResolvers<void>();
  await page.route(`**${base}/texte/*`, async (route) => {
    await release.promise;
    await route.abort();
  });
  await openPart(page, "Antragstexte");
  await goalText(page).fill("Kann weg.");
  await goal(page).getByRole("button", { name: "Text entfernen" }).click();
  await answer(page, true);
  await expect(goalText(page)).not.toBeEditable();
  release.resolve();
  await expect(goalText(page)).toBeEditable();
  await expect(goalText(page)).toHaveValue("Kann weg.");
  await page.unroute(`**${base}/texte/*`);
  await goal(page).getByRole("button", { name: "Text entfernen" }).click();
  await answer(page, true);
  await expect(goal(page)).toHaveCount(0);
  await expect(rescued(page)).toHaveCount(0);
  await expect(section(page, "Antragstexte").getByRole("heading", { level: 2 })).toBeFocused();
});

test("Ein gesperrter Klick verdrängt das Ergebnis des Versands nicht", async ({ page }) => {
  const base = await prepare(page);
  await approve(page);
  const state = { fail: true };
  await page.route(`**${base}`, async (route) => {
    const response = await route.fetch();
    const draft = await response.json();
    if (!state.fail) return route.abort();
    const submission = {
      id: "alt",
      status: "failed",
      snapshotId: draft.approval?.id,
      startedAt: Date.now(),
      submittedAt: null,
      resolvedBy: null,
      copyStatus: null,
      actorName: "Test",
    };
    return route.fulfill({ response, json: { ...draft, submission } });
  });
  await page.reload();
  const dispatch = section(page, "Versand");
  await expect(dispatch.getByRole("status")).toContainText("Es ging nichts raus");
  state.fail = false;
  await send(page);
  await expect(dispatch.getByRole("status")).toHaveText("Der Antrag wurde gesendet.");
  await dispatch.getByRole("button", { name: "Antrag senden" }).click({ force: true });
  await expect(dispatch.getByRole("alert")).toBeVisible();
  await expect(dispatch.getByRole("status")).toHaveText("Der Antrag wurde gesendet.");
});

test("Nach dem Einreichen steht der Fokus auf übrigen Eingaben", async ({ page }) => {
  await setUp(page);
  const id = await createCase(page, "Sommerwerkstatt");
  await openApplication(page, id);
  await chooseWay(page, "post");
  await addText(page, "Ziel", "Erste Fassung.");
  await waiveCosts(page);
  await approve(page);
  const release = Promise.withResolvers<void>();
  await page.route("**/antrag/einreichen", async (route) => {
    await release.promise;
    await route.continue();
  });
  await section(page, "Paket zum Einreichen").locator('button[type="submit"]').click();
  await openPart(page, "Antragstexte");
  await goalText(page).fill("Nachtrag beim Warten.");
  release.resolve();
  await expect(rescued(page)).toContainText("Nachtrag beim Warten.");
  await expect(rescued(page).getByRole("heading")).toBeFocused();
});

test("Entwurf und Vorschau zeigen nie verschiedene Fassungen", async ({ page }) => {
  const base = await prepare(page);
  const state = { count: 0 };
  await page.route(`**${base}/vorschau`, async (route) => {
    state.count += 1;
    await writeElsewhere(page, base, `Fremde Fassung ${state.count}.`);
    await route.continue();
  });
  await openPart(page, "Weg und Anschreiben");
  await section(page, "Weg der Einreichung").getByRole("button", { name: "Weg speichern" }).click();
  await expect(page.getByRole("button", { name: "Stand neu laden" })).toBeVisible();
  await openPart(page, "Antragstexte");
  await expect(goalText(page)).toHaveValue("Erste Fassung.");
  await openPart(page, "Prüfen und freigeben");
  await expect(section(page, "Vorschau und Freigabe")).toContainText("Erste Fassung.");
  await expect(
    section(page, "Vorschau und Freigabe").getByRole("button", { name: "Diesen Stand freigeben" }),
  ).toHaveAttribute("aria-disabled", "true");
});

test("Nach Mitternacht lässt sich der neue Tag wählen", async ({ page }) => {
  await setUp(page);
  const id = await createCase(page, "Sommerwerkstatt");
  await openApplication(page, id);
  await chooseWay(page, "post");
  await addText(page, "Ziel", "Erste Fassung.");
  await waiveCosts(page);
  await page.clock.setFixedTime(new Date("2026-12-30T22:50:00Z"));
  await approve(page);
  const day = section(page, "Paket zum Einreichen").getByLabel("Eingereicht am");
  await expect(day).toHaveValue("2026-12-30");
  await page.clock.setFixedTime(new Date("2026-12-30T23:10:00Z"));
  await day.focus();
  await expect(day).toHaveAttribute("max", "2026-12-31");
  await expect(day).toHaveValue("2026-12-30");
  // The field may still have the focus when the next day begins.
  await page.clock.setFixedTime(new Date("2026-12-31T23:10:00Z"));
  await day.press("ArrowLeft");
  await expect(day).toHaveAttribute("max", "2027-01-01");
});

import { randomBytes } from "node:crypto";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { axe } from "./axe.ts";

const api = "http://127.0.0.1:28210";
const headers = { origin: "http://localhost:5188" };

const setUp = async (page: Page) => {
  expect((await page.request.post(`${api}/__e2e/reset`)).status()).toBe(204);
  await page.goto("/einrichtung");
  await page.getByLabel("Name des Vereins").fill("Testverein Wiesenkreis");
  await page.getByLabel("Einrichtungscode").fill(process.env.ZUWENDUNG_E2E_SETUP ?? "");
  await page.getByLabel("Dein Name").fill("Testperson Alpha");
  await page.getByLabel("E-Mail-Adresse").fill("alpha@example.invalid");
  await page.getByLabel("Passwort", { exact: true }).fill(randomBytes(20).toString("base64"));
  await page.getByRole("button", { name: "Verein einrichten" }).click();
  await expect(page.getByRole("heading", { name: "Testverein Wiesenkreis" })).toBeVisible();
};

const createCase = async (page: Page, name: string) => {
  const response = await page.request.post("/api/akten", {
    headers,
    data: {
      name,
      giver: "Beispielstiftung",
      kind: "Stiftung",
      sourceUrl: null,
      checkedAt: null,
      deadlineState: "unklar",
      deadline: null,
      amountState: "unklar",
      amountFromCents: null,
      amountToCents: null,
      rationale: null,
      notes: "",
      status: "entwurf",
    },
  });
  expect(response.status()).toBe(201);
  const { row } = await response.json();
  return String(row.id);
};

const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

const openApplication = async (page: Page, id: string) => {
  await page.goto(`/akten/${id}`);
  await page.getByRole("link", { name: "Antrag öffnen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^Antrag:/ })).toBeVisible();
};

/** Presses a button and checks that the focus stays on it. */
const press = async (button: Locator) => {
  await button.click();
  await expect(button).toBeFocused();
};

const addText = async (page: Page, heading: string, text: string) => {
  const texts = section(page, "Antragstexte").getByRole("form", { name: "Neuer Text" });
  await texts.getByLabel("Überschrift").fill(heading);
  await texts.getByRole("textbox", { name: "Text", exact: true }).fill(text);
  await press(texts.getByRole("button", { name: "Text hinzufügen" }));
  await expect(page.getByRole("form", { name: heading, exact: true })).toBeVisible();
  await expect(texts.getByLabel("Überschrift")).toHaveValue("");
};

const chooseWay = async (page: Page, way: "email" | "portal", target: string) => {
  const form = section(page, "Weg der Einreichung");
  await form.getByRole("combobox", { name: "Weg", exact: true }).selectOption(way);
  await form.getByLabel(way === "email" ? "Empfänger" : "Adresse des Portals").fill(target);
  await press(form.getByRole("button", { name: "Weg speichern" }));
  await expect(form.getByRole("status")).toHaveText("Gespeichert.");
};

const writeCover = async (page: Page) => {
  const cover = section(page, "Anschreiben");
  await cover.getByLabel("Betreff").fill("Antrag Sommerwerkstatt");
  await cover
    .getByRole("textbox", { name: "Text der Nachricht" })
    .fill("Guten Tag,\n\nanbei unser Antrag.");
  await press(cover.getByRole("button", { name: "Anschreiben speichern" }));
  await expect(cover.getByRole("status")).toHaveText("Gespeichert.");
};

const waiveCosts = async (page: Page) => {
  const costs = section(page, "Kosten und Finanzierung");
  await costs.getByRole("button", { name: "Kein Kostenplan nötig" }).click();
  await expect(costs.getByText("Für diesen Antrag ist kein Kostenplan nötig.")).toBeVisible();
};

const writeCosts = async (page: Page) => {
  const costs = section(page, "Kosten und Finanzierung");
  for (const [number, kind, label] of [
    [1, "ausgabe", "Material"],
    [2, "foerderung", "Zuschuss"],
  ] as const) {
    await costs.getByRole("button", { name: "Position hinzufügen" }).click();
    const row = costs.getByRole("group", { name: `Position ${number}` });
    await expect(row.getByRole("combobox", { name: "Art" })).toBeFocused();
    await row.getByRole("combobox", { name: "Art" }).selectOption(kind);
    await row.getByLabel("Bezeichnung").fill(label);
    await row.getByLabel("Betrag (Euro)").fill("1.234,56");
  }
  await expect(costs.getByText("Ausgeglichen.", { exact: true })).toBeVisible();
  await press(costs.getByRole("button", { name: "Kostenplan speichern" }));
  await expect(costs.getByRole("status")).toHaveText("Gespeichert.");
};

const approve = async (page: Page) => {
  const preview = section(page, "Vorschau und Freigabe");
  await preview.getByRole("button", { name: "Diesen Stand freigeben" }).click();
  await expect(preview.getByText(/^Freigegeben von Testperson Alpha/)).toBeVisible();
};

const send = async (page: Page) => {
  page.once("dialog", (dialog) => {
    expect(dialog.message()).toContain("Antrag Sommerwerkstatt");
    expect(dialog.message()).toContain("@example.invalid");
    void dialog.accept();
  });
  await section(page, "Versand").getByRole("button", { name: "Antrag senden" }).click();
};

const mails = async (page: Page) =>
  (await (await page.request.get(`${api}/__e2e/mails`)).json()).recipients as string[];

const pdf = (note: string) => Buffer.from(`%PDF-1.4\n% ${note}\nstartxref\n0\n%%EOF\n`);

const uploadDocument = async (page: Page) => {
  await page.getByRole("link", { name: "Vereinsunterlagen", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Vereinsunterlagen" })).toBeVisible();
  const upload = section(page, "Unterlage hochladen");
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
  await stored.getByLabel("bescheid.pdf gültig bis").fill("2099-12-31");
  await press(stored.getByRole("button", { name: "Datum speichern" }));
  await expect(stored.getByText(/Gültig bis/).first()).toBeVisible();
  const download = page.waitForEvent("download");
  await stored.getByRole("link", { name: "bescheid.pdf" }).click();
  expect((await download).suggestedFilename()).toBe("bescheid.pdf");
  await axe(page);
};

const attach = async (page: Page) => {
  const files = section(page, "Anlagen");
  await files
    .getByRole("combobox", { name: "Aus den Vereinsunterlagen" })
    .selectOption({ index: 1 });
  await press(files.getByRole("button", { name: "Unterlage anhängen" }));
  await expect(files.getByRole("link", { name: "bescheid.pdf" })).toBeVisible();
  await files.getByLabel("Datei").setInputFiles({
    name: "plan.pdf",
    mimeType: "application/pdf",
    buffer: pdf("zweites Beispiel"),
  });
  await files.getByRole("button", { name: "Hochladen" }).click();
  await expect(files.getByRole("link", { name: "plan.pdf" })).toBeVisible();
  page.once("dialog", (dialog) => void dialog.accept());
  await files.getByRole("button", { name: "plan.pdf entfernen" }).click();
  await expect(files.getByRole("link", { name: "plan.pdf" })).toBeHidden();
  await expect(files.getByRole("heading", { name: "Anlagen" })).toBeFocused();
};

const answerQuestion = async (page: Page) => {
  const questions = section(page, "Fragen");
  await questions.getByLabel("Neue Frage").fill("Wie viele Plätze gibt es?");
  await press(questions.getByRole("button", { name: "Frage festhalten" }));
  await expect(
    section(page, "Offene Punkte und Hinweise").getByRole("link", { name: /^Offene Frage/ }),
  ).toBeVisible();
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
    await expect(page.getByRole("heading", { level: 3 }).first()).toHaveText("Ablauf");
    await expect(flow.getByRole("button", { name: "Nach oben" })).toBeFocused();
    await writeCosts(page);
    await answerQuestion(page);
    await attach(page);
    await axe(page);
  });

  await test.step("Freigeben, ändern und gesperrtes Senden", async () => {
    await approve(page);
    const goal = page.getByRole("form", { name: "Ziel" });
    await goal
      .getByRole("textbox", { name: "Text", exact: true })
      .fill("Wir bauen zwölf Nistkästen.");
    await press(goal.getByRole("button", { name: "Text speichern" }));
    await expect(goal.getByRole("status")).toContainText("Die Freigabe ist erloschen.");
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
    await page.getByRole("link", { name: "Zurück zur Akte" }).click();
    await expect(page.getByRole("button", { name: "Als bewilligt markieren" })).toBeVisible();
    await expect(page.getByText("E-Mail gesendet")).toBeVisible();
    await expect(page.getByText("Antrag freigegeben").first()).toBeVisible();
    await axe(page);
    await page.getByRole("button", { name: "Als bewilligt markieren" }).click();
    await page.getByRole("button", { name: "Abschließen" }).click();
    await expect(page.getByRole("button", { name: "Abschließen" })).toBeHidden();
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

  page.once("dialog", (dialog) => {
    expect(dialog.message()).toContain("Anschreiben");
    void dialog.dismiss();
  });
  await save.click();
  await page.reload();
  await expect(section(page, "Anschreiben").getByLabel("Betreff")).toHaveValue(
    "Antrag Sommerwerkstatt",
  );

  await way.getByRole("combobox", { name: "Weg", exact: true }).selectOption("post");
  page.once("dialog", (dialog) => void dialog.accept());
  await press(save);
  await expect(section(page, "Anschreiben")).toBeHidden();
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
  page.once("dialog", (dialog) => void dialog.accept());
  await dispatch.getByRole("button", { name: "Ist nicht angekommen" }).click();
  await expect(dispatch.getByText(/Der Versand ist gescheitert/).first()).toBeVisible();
  await expect(dispatch.getByRole("button", { name: "Antrag senden" })).toBeVisible();
  await axe(page);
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

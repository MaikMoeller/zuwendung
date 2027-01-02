import { randomBytes } from "node:crypto";
import { expect, type Locator, type Page } from "@playwright/test";
import { answer } from "./ask.ts";
import { apiOrigin, webOrigin } from "./ports.ts";

export const headers = { origin: webOrigin };

/** The first page after signing in, which names the club below its heading */
export const onOverview = async (page: Page, club: string) => {
  await expect(page.getByRole("heading", { level: 1, name: "Übersicht" })).toBeVisible();
  await expect(page.getByText(club, { exact: false })).toBeVisible();
};

export const setUp = async (
  page: Page,
  { club = "Testverein Wiesenkreis", person = "Testperson Alpha" } = {},
) => {
  expect((await page.request.post(`${apiOrigin}/__e2e/reset`)).status()).toBe(204);
  await page.goto("/einrichtung");
  await page.getByLabel("Name des Vereins").fill(club);
  await page.getByLabel("Einrichtungscode").fill(process.env.ZUWENDUNG_E2E_SETUP ?? "");
  await page.getByLabel("Dein Name").fill(person);
  await page.getByLabel("E-Mail-Adresse").fill("alpha@example.invalid");
  await page.getByLabel("Passwort", { exact: true }).fill(randomBytes(20).toString("base64"));
  await page.getByRole("button", { name: "Verein einrichten" }).click();
  await onOverview(page, club);
};

export const createCase = async (page: Page, name: string) => {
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

export const section = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

export const openApplication = async (page: Page, id: string) => {
  await page.goto(`/akten/${id}`);
  await page.getByRole("link", { name: "Antrag öffnen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Antrag", exact: true })).toBeVisible();
};

/** Opens a part of an application or a report in the list of its parts. */
export const openPart = async (page: Page, name: string) => {
  const link = page
    .getByRole("navigation", { name: "Abschnitte" })
    .getByRole("link", { name: new RegExp(`^${name}`) });
  await link.click();
  await expect(link).toHaveAttribute("aria-current", "page");
};

/** What still has to be settled, above the parts */
export const openPoints = (page: Page) =>
  page.getByRole("region", { name: /Punkte? vor der Freigabe klären|^Offene Punkte/ });

export const backToCase = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Pfad" }).getByRole("link", { name, exact: true });

/** Presses a button and checks that the focus stays on it. */
export const press = async (button: Locator) => {
  await button.click();
  await expect(button).toBeFocused();
};

export const addText = async (page: Page, heading: string, text: string, part = "Antragstexte") => {
  await openPart(page, part);
  const texts = section(page, part);
  const add = texts.getByRole("button", { name: "Text hinzufügen" });
  await add.click();
  const form = texts.getByRole("form", { name: "Neuer Text" });
  await expect(form.getByLabel("Überschrift")).toBeFocused();
  await form.getByLabel("Überschrift").fill(heading);
  await form.getByRole("textbox", { name: "Text", exact: true }).fill(text);
  await form.getByRole("button", { name: "Text hinzufügen" }).click();
  await expect(page.getByRole("form", { name: heading, exact: true })).toBeVisible();
  await expect(form).toHaveCount(0);
  await expect(add).toBeFocused();
};

export const chooseWay = async (page: Page, way: "email" | "portal" | "post", target = "") => {
  await openPart(page, "Weg und Anschreiben");
  const form = section(page, "Weg der Einreichung");
  await form.getByRole("combobox", { name: "Weg", exact: true }).selectOption(way);
  if (way !== "post")
    await form.getByLabel(way === "email" ? "Empfänger" : "Adresse des Portals").fill(target);
  await press(form.getByRole("button", { name: "Weg speichern" }));
  await expect(form.getByRole("status")).toHaveText("Gespeichert.");
};

export const writeCover = async (page: Page) => {
  await openPart(page, "Weg und Anschreiben");
  const cover = section(page, "Anschreiben");
  await cover.getByLabel("Betreff").fill("Antrag Sommerwerkstatt");
  await cover
    .getByRole("textbox", { name: "Text der Nachricht" })
    .fill("Guten Tag,\n\nanbei unser Antrag.");
  await press(cover.getByRole("button", { name: "Anschreiben speichern" }));
  await expect(cover.getByRole("status")).toHaveText("Gespeichert.");
};

export const waiveCosts = async (page: Page) => {
  await openPart(page, "Kosten und Finanzierung");
  const costs = section(page, "Kosten und Finanzierung");
  await costs.getByRole("button", { name: "Kein Kostenplan nötig" }).click();
  await expect(costs.getByText("Für diesen Antrag ist kein Kostenplan nötig.")).toBeVisible();
};

export const approve = async (page: Page) => {
  await openPart(page, "Prüfen und freigeben");
  const preview = section(page, "Vorschau und Freigabe");
  await preview.getByRole("button", { name: "Diesen Stand freigeben" }).click();
  await expect(preview.getByText(/^Freigegeben von Testperson Alpha/)).toBeVisible();
};

export const send = async (page: Page) => {
  await section(page, "Versand").getByRole("button", { name: "Antrag senden" }).click();
  await answer(page, true, "Antrag Sommerwerkstatt", "@example.invalid");
};

export const mails = async (page: Page) =>
  (await (await page.request.get(`${apiOrigin}/__e2e/mails`)).json()).recipients as string[];

export const pdf = (note: string) => Buffer.from(`%PDF-1.4\n% ${note}\nstartxref\n0\n%%EOF\n`);

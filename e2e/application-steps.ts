import { randomBytes } from "node:crypto";
import { expect, type Locator, type Page } from "@playwright/test";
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
  await expect(page.getByRole("heading", { level: 1, name: /^Antrag:/ })).toBeVisible();
};

/** Presses a button and checks that the focus stays on it. */
export const press = async (button: Locator) => {
  await button.click();
  await expect(button).toBeFocused();
};

export const addText = async (page: Page, heading: string, text: string) => {
  const texts = section(page, "Antragstexte").getByRole("form", { name: "Neuer Text" });
  await texts.getByLabel("Überschrift").fill(heading);
  await texts.getByRole("textbox", { name: "Text", exact: true }).fill(text);
  await press(texts.getByRole("button", { name: "Text hinzufügen" }));
  await expect(page.getByRole("form", { name: heading, exact: true })).toBeVisible();
  await expect(texts.getByLabel("Überschrift")).toHaveValue("");
};

export const chooseWay = async (page: Page, way: "email" | "portal" | "post", target = "") => {
  const form = section(page, "Weg der Einreichung");
  await form.getByRole("combobox", { name: "Weg", exact: true }).selectOption(way);
  if (way !== "post")
    await form.getByLabel(way === "email" ? "Empfänger" : "Adresse des Portals").fill(target);
  await press(form.getByRole("button", { name: "Weg speichern" }));
  await expect(form.getByRole("status")).toHaveText("Gespeichert.");
};

export const writeCover = async (page: Page) => {
  const cover = section(page, "Anschreiben");
  await cover.getByLabel("Betreff").fill("Antrag Sommerwerkstatt");
  await cover
    .getByRole("textbox", { name: "Text der Nachricht" })
    .fill("Guten Tag,\n\nanbei unser Antrag.");
  await press(cover.getByRole("button", { name: "Anschreiben speichern" }));
  await expect(cover.getByRole("status")).toHaveText("Gespeichert.");
};

export const waiveCosts = async (page: Page) => {
  const costs = section(page, "Kosten und Finanzierung");
  await costs.getByRole("button", { name: "Kein Kostenplan nötig" }).click();
  await expect(costs.getByText("Für diesen Antrag ist kein Kostenplan nötig.")).toBeVisible();
};

export const approve = async (page: Page) => {
  const preview = section(page, "Vorschau und Freigabe");
  await preview.getByRole("button", { name: "Diesen Stand freigeben" }).click();
  await expect(preview.getByText(/^Freigegeben von Testperson Alpha/)).toBeVisible();
};

export const send = async (page: Page) => {
  page.once("dialog", (dialog) => {
    expect(dialog.message()).toContain("Antrag Sommerwerkstatt");
    expect(dialog.message()).toContain("@example.invalid");
    void dialog.accept();
  });
  await section(page, "Versand").getByRole("button", { name: "Antrag senden" }).click();
};

export const mails = async (page: Page) =>
  (await (await page.request.get(`${apiOrigin}/__e2e/mails`)).json()).recipients as string[];

export const pdf = (note: string) => Buffer.from(`%PDF-1.4\n% ${note}\nstartxref\n0\n%%EOF\n`);

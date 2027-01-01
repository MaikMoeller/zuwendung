import { expect, type Page } from "@playwright/test";
import { headers, setUp } from "./application-steps.ts";

/** 120 characters, once as words and once without a place to break */
export const longName = "Sonderprogramm für Werkstätten, Gärten und Begegnung auf der großen Wiese "
  .repeat(2)
  .slice(0, 119)
  .concat("X");
export const unbroken = "Wiesenwerkstattprogramm".repeat(6).slice(0, 120);

const post = async (page: Page, path: string, data: object) => {
  const response = await page.request.post(path, { headers, data });
  expect(response.ok(), `${path} ${await response.text()}`).toBe(true);
  return response.json();
};

export const addRecord = async (
  page: Page,
  group: "treffer" | "akten",
  name: string,
  more: object = {},
) => {
  const { row } = await post(page, `/api/${group}`, {
    name,
    giver: "Beispielstiftung",
    kind: "Stiftung",
    sourceUrl: "https://example.invalid/programm",
    checkedAt: "2026-12-01",
    deadlineState: "unklar",
    deadline: null,
    amountState: "unklar",
    amountFromCents: null,
    amountToCents: null,
    rationale: "Passt zur Werkstatt.",
    ...(group === "akten" && { notes: "", status: "entwurf" }),
    confirmDuplicate: true,
    ...more,
  });
  return String(row.id);
};

export const addEntry = (page: Page, akteId: string, title: string, due: string | null) =>
  post(page, `/api/akten/${akteId}/fristen`, {
    kind: due ? "frist" : "aufgabe",
    title,
    due,
    note: "",
    assigneeId: null,
  });

/** A club whose every name is as long as the app allows. Returns the pages of single records. */
export const fillWithLongNames = async (page: Page) => {
  await setUp(page, { club: longName, person: unbroken });
  const lead = await addRecord(page, "treffer", longName, { giver: unbroken });
  await addRecord(page, "treffer", unbroken, { giver: longName });
  const draft = await addRecord(page, "akten", unbroken, { giver: longName });
  await addEntry(page, draft, unbroken, "2020-04-01");
  await addEntry(page, draft, longName, null);
  const granted = await addRecord(page, "akten", longName, {
    giver: unbroken,
    status: "eingereicht",
  });
  await page.goto(`/akten/${granted}`);
  await page.getByRole("button", { name: "Als bewilligt markieren", exact: true }).click();
  const duties = page.getByRole("region", { name: "Pflichten", exact: true });
  const form = duties.getByRole("form", { name: "Neue Pflicht" });
  await form.getByLabel("Titel").fill(longName);
  await form.getByLabel(/^Datum/).fill("2099-03-01");
  await form.getByRole("button", { name: "Pflicht anlegen" }).click();
  const report = page.getByRole("link", { name: `Bericht zu ${longName}` });
  const reportPage = String(await report.getAttribute("href"));
  await post(page, "/api/ideen", { title: unbroken });
  await page.goto("/ideen");
  const idea = page.getByRole("main").getByRole("link", { name: unbroken }).first();
  const ideaPage = String(await idea.getAttribute("href"));
  await page.goto("/foerdergeber");
  const giver = page.getByRole("main").getByRole("link", { name: unbroken }).first();
  return [
    `/treffer/${lead}`,
    `/akten/${draft}`,
    `/akten/${draft}/antrag`,
    `/akten/${granted}`,
    reportPage,
    ideaPage,
    String(await giver.getAttribute("href")),
  ];
};

import { expect, type Locator, type Page } from "@playwright/test";
import { headers, setUp } from "./application-steps.ts";
import { openForm, openTab } from "./record-steps.ts";

export const heading = (page: Page) => page.getByRole("heading", { level: 1 });
export const navigation = (page: Page) => page.getByRole("navigation", { name: "Hauptnavigation" });
export const capture = (page: Page) => page.getByRole("button", { name: "Erfassen", exact: true });

/** Title and focus follow every change of page. */
export const expectArrival = async (page: Page) => {
  // The address changes before the page does.
  await expect(async () => {
    const title = (await heading(page).textContent({ timeout: 1000 }))?.trim();
    await expect(page).toHaveTitle(`${title} · Zuwendung`, { timeout: 500 });
  }).toPass({ timeout: 5000 });
  await expect(page.getByRole("main")).toBeFocused();
};

/** A finger needs 44px everywhere, a mouse on a wide screen 36px (DESIGN.md, Dichte). */
export const tooSmall = (scope: Locator) =>
  scope.locator("a:visible, button:visible, select:visible, input:visible").evaluateAll((targets) =>
    targets.flatMap((target) => {
      const { width, height } = target.getBoundingClientRect();
      const mouse = matchMedia("(width >= 48rem) and (pointer: fine)").matches;
      const least = mouse ? 36 : 44;
      return width < least || height < least ? [`${target.textContent} ${width} x ${height}`] : [];
    }),
  );

/** 120 characters, once as words and once without a place to break */
export const longName = "Sonderprogramm für Werkstätten, Gärten und Begegnung auf der großen Wiese "
  .repeat(2)
  .slice(0, 119)
  .concat("X");
export const unbroken = "Wiesenwerkstattprogramm".repeat(6).slice(0, 120);

export const post = async (page: Page, path: string, data: object) => {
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

/** An idea with a condition that nobody rated for it, so the lists name it with its numbers */
export const linkIdea = async (page: Page, lead: string, idea: string) => {
  const linked = await page.request.put(`/api/treffer/${lead}/ideen/${idea}`, { headers });
  expect(linked.ok()).toBe(true);
  await post(page, `/api/treffer/${lead}/bedingungen`, {
    kind: "projekt",
    text: longName,
    source: "Richtlinie Abschnitt 2",
  });
};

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
  await openTab(page, "Pflichten");
  const duties = page.getByRole("region", { name: "Pflichten", exact: true });
  const form = await openForm(duties, "Neue Pflicht");
  await form.getByLabel("Titel").fill(longName);
  await form.getByLabel(/^Datum/).fill("2099-03-01");
  await form.getByRole("button", { name: "Pflicht anlegen" }).click();
  const report = page.getByRole("link", { name: `Bericht zu ${longName}` });
  const reportPage = String(await report.getAttribute("href"));
  const { idea: linked } = await post(page, "/api/ideen", { title: unbroken });
  await linkIdea(page, lead, String(linked.id));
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

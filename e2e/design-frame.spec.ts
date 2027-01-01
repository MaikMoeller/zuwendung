import { expect, type Locator, test } from "@playwright/test";
import { section, setUp } from "./application-steps.ts";
import { axe } from "./axe.ts";
import {
  addEntry,
  addRecord,
  expectArrival,
  heading,
  linkIdea,
  longName,
  navigation,
  post,
  tooSmall,
  unbroken,
} from "./design-steps.ts";

const phone = { width: 390, height: 844 };

test("Ein Ausfall beim Seitenwechsel lässt den Rahmen mit Titel und Fokus stehen", async ({
  page,
}) => {
  await setUp(page);
  let broken = true;
  await page.route("**/api/session", (route) =>
    broken ? route.fulfill({ status: 503, json: { error: "unavailable" } }) : route.continue(),
  );
  await navigation(page).getByRole("link", { name: "Akten" }).click();
  await expect(heading(page)).toHaveText("Die Seite ließ sich nicht laden");
  await expectArrival(page);
  await expect(page.getByRole("link", { name: "Zum Inhalt" })).toHaveAttribute("href", "#content");
  await expect(page.getByRole("banner").getByRole("link", { name: "Zuwendung" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Rechtliches" })).toBeVisible();
  expect(await tooSmall(page.locator("body"))).toEqual([]);
  await axe(page);
  broken = false;
  await page.getByRole("button", { name: "Erneut versuchen" }).click();
  await expect(heading(page)).toHaveText("Akten");
  await expect(navigation(page)).toBeVisible();
  await expectArrival(page);
});

test("Neue Treffer stehen am Handy vor den Akten und am PC neben den Aufgaben", async ({
  page,
}) => {
  await setUp(page);
  const top = async (name: string) => (await section(page, name).boundingBox())?.y ?? -1;
  await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText([
    "Zu erledigen",
    "Neue Treffer",
    "Laufende Akten",
  ]);
  expect(await top("Neue Treffer")).toBe(await top("Zu erledigen"));
  await page.setViewportSize(phone);
  expect(await top("Neue Treffer")).toBeGreaterThan(await top("Zu erledigen"));
  expect(await top("Laufende Akten")).toBeGreaterThan(await top("Neue Treffer"));
});

test("Fristen sagen, wenn eine Akte fehlt, und melden das Abhaken oben", async ({ page }) => {
  await page.setViewportSize(phone);
  await setUp(page);
  const id = await addRecord(page, "akten", "Sommerwerkstatt");
  const other = await addRecord(page, "akten", "Wiesenfest");
  await addEntry(page, id, "Angebote einholen", "2020-04-01");
  await addEntry(page, other, "Zelt leihen", "2020-05-01");
  let broken = true;
  const asked: string[] = [];
  await page.route("**/api/akten/*", (route) => {
    asked.push(route.request().url());
    return broken && route.request().url().endsWith(id)
      ? route.fulfill({ status: 500, json: { error: "internal-detail" } })
      : route.continue();
  });
  await page.goto("/fristen");
  const hint = page.getByText("Nicht alle Akten ließen sich laden", { exact: false });
  await expect(hint).toBeVisible();
  const tick = page.getByRole("button", { name: "Angebote einholen erledigen" });
  await expect(tick).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Zelt leihen erledigen" })).toBeVisible();
  await axe(page);
  broken = false;
  await page.getByRole("button", { name: "Erneut versuchen" }).click();
  await expect(hint).toHaveCount(0);
  await tick.click();
  await expect(tick).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Offene Fristen und Aufgaben" })).toBeFocused();
  const message = page.getByRole("status").filter({ hasText: "Angebote einholen" });
  const first = page.getByRole("main").getByRole("listitem").first();
  expect((await message.boundingBox())?.y).toBeLessThan((await first.boundingBox())?.y ?? 0);

  asked.length = 0;
  await page.goto("/fristen?person=niemand");
  await expect(page.getByRole("button", { name: "Zelt leihen erledigen" })).toBeVisible();
  expect(asked.length).toBeGreaterThan(0);
  asked.length = 0;
  await page.goto("/fristen?person=unbekannt");
  await expect(page.getByText("Nichts offen", { exact: true })).toBeVisible();
  expect(asked).toEqual([]);
});

test("Ein Seitenwechsel beginnt oben, und Zurück findet die alte Stelle", async ({ page }) => {
  await page.setViewportSize(phone);
  await setUp(page);
  for (const index of Array.from({ length: 12 }, (_, position) => position + 1))
    await addRecord(page, "treffer", `Wiesenfonds ${index}`);
  await page.goto("/treffer");
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(12);
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600);
  await navigation(page).getByRole("link", { name: "Fristen" }).click();
  await expect(heading(page)).toHaveText("Fristen");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.goBack();
  await expect(heading(page)).toHaveText("Treffer");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600);
});

test("Die Tabelle am PC bricht weder Spaltentitel noch Datum mitten im Wort um", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setUp(page);
  const lead = await addRecord(page, "treffer", longName, {
    giver: unbroken,
    deadlineState: "bekannt",
    deadline: "2099-01-31",
  });
  const { idea } = await post(page, "/api/ideen", { title: longName });
  await linkIdea(page, lead, String(idea.id));
  await page.goto("/treffer");
  const lines = (target: Locator) =>
    target.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
    });
  const table = page.getByRole("table");
  for (const name of ["Priorität", "Frist", "Förderhöhe"])
    expect(await lines(table.getByRole("columnheader", { name })), name).toBe(1);
  expect(await lines(table.getByRole("cell", { name: "31.01.2099" }))).toBe(1);
  const scrolls = await table.evaluate(
    ({ parentElement: box }) => box !== null && box.scrollWidth > box.clientWidth,
  );
  expect(scrolls).toBe(false);
});

test("Die Übersicht zeigt je Bereich fünf Einträge und führt zu allen", async ({ page }) => {
  await setUp(page);
  const id = await addRecord(page, "akten", "Akte 1");
  for (const number of [1, 2, 3, 4, 5, 6]) {
    await addEntry(page, id, `Aufgabe ${number}`, null);
    await addRecord(page, "treffer", `Treffer ${number}`);
    if (number > 1) await addRecord(page, "akten", `Akte ${number}`);
  }
  await page.reload();
  for (const [name, link, path] of [
    ["Zu erledigen", "Alle Fristen", "/fristen"],
    ["Neue Treffer", "Alle ansehen", "/treffer"],
    ["Laufende Akten", "Alle ansehen", "/akten"],
  ] as const) {
    const part = section(page, name);
    await expect(part.getByRole("listitem"), name).toHaveCount(5);
    await expect(part.getByRole("heading", { level: 2 }).locator(".."), name).toContainText("6");
    await expect(part.getByRole("link", { name: link })).toHaveAttribute("href", path);
  }
});

test("Frist und Aufgabe mit gleichem Namen sind in der Liste zu unterscheiden", async ({
  page,
}) => {
  await setUp(page);
  const id = await addRecord(page, "akten", "Sommerwerkstatt");
  const same = { title: "Bericht", due: "2099-05-01", note: "", assigneeId: null };
  await post(page, `/api/akten/${id}/fristen`, { ...same, kind: "frist" });
  await post(page, `/api/akten/${id}/fristen`, { ...same, kind: "aufgabe" });
  await page.goto("/fristen");
  const list = section(page, "Offene Fristen und Aufgaben");
  for (const kind of ["Frist", "Aufgabe"]) {
    const row = list.getByRole("listitem").filter({ hasText: `${kind} · Sommerwerkstatt` });
    await expect(row).toHaveCount(1);
    await expect(
      row.getByRole("button", { name: "Bericht erledigen" }),
    ).toHaveAccessibleDescription(`Eigener Termin 01.05.2099 ${kind} · Sommerwerkstatt`);
  }
});

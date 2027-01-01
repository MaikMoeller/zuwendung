import { expect, test } from "@playwright/test";
import { section, setUp } from "./application-steps.ts";
import { axe } from "./axe.ts";
import {
  addEntry,
  addRecord,
  expectArrival,
  heading,
  navigation,
  tooSmall,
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

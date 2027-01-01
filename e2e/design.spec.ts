import { expect, type Page, test } from "@playwright/test";
import { section, setUp } from "./application-steps.ts";
import { axe } from "./axe.ts";
import {
  addEntry,
  addRecord,
  capture,
  expectArrival,
  fillWithLongNames,
  heading,
  navigation,
  tooSmall,
} from "./design-steps.ts";

const phone = { width: 390, height: 844 };
const areas = {
  "/": "Übersicht",
  "/treffer": "Treffer",
  "/akten": "Akten",
  "/fristen": "Fristen",
  "/suche": "Suche",
  "/ideen": "Ideen",
  "/foerdergeber": "Fördergeber",
  "/verein": "Vereinsdaten",
  "/vereinsunterlagen": "Vereinsunterlagen",
  "/zahlungen": "Zahlungen und Belege",
  "/personen": "Personen",
  "/zugaenge": "Zugänge",
  "/rechtliches": "Rechtliches",
};
const bar = ["/", "/treffer", "/akten", "/fristen"];

/** The path of a link, without its hash */
const open = async (page: Page, path: string) => {
  await expect(page).toHaveURL((url) => url.pathname === path);
  await expect(heading(page)).toBeVisible();
};

const expectFit = async (page: Page, paths: string[]) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of paths) {
    await page.goto(path);
    await expect(heading(page)).toBeVisible();
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width, path).toBeLessThanOrEqual(360);
  }
};

// Vite's dev server sends over a thousand files per page and stalls after some twenty full loads
// in one browser context, so the pages are spread over several tests.
test("Lange Namen machen bei 360 px keinen Bereich breiter", async ({ page }) => {
  await fillWithLongNames(page);
  await expectFit(page, Object.keys(areas).slice(0, 7));
});

test("Lange Namen machen bei 360 px auch die übrigen Bereiche nicht breiter", async ({ page }) => {
  await fillWithLongNames(page);
  await expectFit(page, [...Object.keys(areas).slice(7), "/mehr"]);
});

test("Lange Namen machen bei 360 px keine einzelne Seite breiter", async ({ page }) => {
  const records = await fillWithLongNames(page);
  await expectFit(page, ["/treffer/neu", "/akten/neu", ...records, "/gibt-es-nicht"]);
  expect(await tooSmall(page.getByRole("banner"))).toEqual([]);
  await page.context().clearCookies();
  await expectFit(page, ["/anmelden", "/einrichtung", "/einladung"]);
});

test("Mit langen Namen bleiben die Ziele groß genug und barrierefrei", async ({ page }) => {
  await fillWithLongNames(page);
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ["/", "/treffer", "/akten", "/fristen", "/mehr"]) {
    await page.goto(path);
    await expect(heading(page)).toBeVisible();
    expect(await tooSmall(page.locator("body")), path).toEqual([]);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const path of ["/", "/treffer", "/akten"]) {
    await page.goto(path);
    await expect(heading(page)).toBeVisible();
    expect(await tooSmall(page.locator("body")), `${path} 1280`).toEqual([]);
  }
  await page.goto("/");
  await axe(page);
  await page.goto("/fristen");
  await axe(page);
});

test("Am Handy zeigt die Übersicht zuerst, was überfällig ist, und hakt es ab", async ({
  page,
}) => {
  await page.setViewportSize(phone);
  await setUp(page);
  const todo = section(page, "Zu erledigen");
  await expect(todo.getByText("Nichts offen")).toBeVisible();
  expect(await tooSmall(page.locator("body"))).toEqual([]);
  const id = await addRecord(page, "akten", "Sommerwerkstatt");
  await addRecord(page, "akten", "Wiesenfest", {
    deadlineState: "bekannt",
    deadline: "2099-05-01",
  });
  await addEntry(page, id, "Fotos sammeln", null);
  await addEntry(page, id, "Angebote einholen", "2020-04-01");
  await page.reload();

  const rows = todo.getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Angebote einholen");
  await expect(rows.nth(0)).toContainText("Seit 01.04.2020 überfällig");
  await expect(rows.nth(0)).toContainText("Eigener Termin");
  await expect(rows.nth(1)).toContainText("Antrag einreichen");
  await expect(rows.nth(1)).toContainText("Frist des Fördergebers");
  await expect(rows.nth(1).getByRole("button")).toHaveCount(0);
  await expect(rows.nth(2)).toContainText("Ohne Datum");
  await expect(rows.nth(0)).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const header = await page.getByRole("banner").boundingBox();
  expect(header?.height).toBeLessThanOrEqual(64);
  await axe(page);

  const tick = todo.getByRole("button", { name: "Angebote einholen erledigen" });
  await tick.focus();
  await page.keyboard.press("Space");
  await expect(todo.getByText("Angebote einholen", { exact: true })).toHaveCount(0);
  await expect(todo.getByRole("status")).toContainText("Angebote einholen");
  await expect(todo.getByRole("heading", { name: "Zu erledigen" })).toBeFocused();
  await expect(rows).toHaveCount(2);
  await page.goto(`/akten/${id}`);
  await expect(page.getByText(/^Erledigt am .* von Testperson Alpha$/)).toBeVisible();
});

test("Alle Bereiche sind über die Navigation erreichbar", async ({ page }) => {
  await setUp(page);
  for (const [path, name] of Object.entries(areas)) {
    await navigation(page).getByRole("link", { name, exact: true }).click();
    await open(page, path);
    if (path !== "/") await expectArrival(page);
  }

  await page.setViewportSize(phone);
  await page.goto("/");
  await expect(navigation(page).getByRole("link")).toHaveText([
    "Übersicht",
    "Treffer",
    "Akten",
    "Fristen",
    "Mehr",
  ]);
  const other = Object.entries(areas).filter(([path]) => !bar.includes(path));
  await navigation(page).getByRole("link", { name: "Mehr" }).press("Enter");
  await open(page, "/mehr");
  await expectArrival(page);
  const legal = await page.getByRole("link", { name: "Rechtliches" }).boundingBox();
  const tabs = await navigation(page).boundingBox();
  expect((legal?.y ?? 0) + (legal?.height ?? 0)).toBeLessThanOrEqual(tabs?.y ?? 0);
  for (const [path, name] of other) {
    await page.getByRole("main").getByRole("link", { name, exact: true }).press("Enter");
    await open(page, path);
    await expectArrival(page);
    await expect(navigation(page).getByRole("link", { name: "Mehr" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect(await tooSmall(page.getByRole("banner")), path).toEqual([]);
    await page.getByRole("banner").getByRole("link", { name: "Mehr" }).click();
    await open(page, "/mehr");
    await expectArrival(page);
  }
  await page.getByRole("main").getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/anmelden$/);
  await expect(navigation(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Rechtliches" })).toBeVisible();
  expect(await tooSmall(page.getByRole("banner"))).toEqual([]);
  expect(await tooSmall(page.getByRole("contentinfo"))).toEqual([]);
});

test("Erfassen führt zum richtigen Formular und gibt den Fokus zurück", async ({ page }) => {
  await page.setViewportSize(phone);
  await setUp(page);
  const id = await addRecord(page, "akten", "Sommerwerkstatt");
  const dialog = page.getByRole("dialog");
  await capture(page).focus();
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("heading", { name: "Erfassen" })).toBeVisible();
  await axe(page);
  expect(await tooSmall(dialog)).toEqual([]);
  await expect(page.locator("svg path:not([d])")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(capture(page)).toBeFocused();

  await capture(page).click();
  await dialog.getByRole("button", { name: /^Notiz/ }).press("Enter");
  await expect(dialog.getByRole("button", { name: "Zurück zur Auswahl" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("button", { name: /^Notiz/ })).toBeFocused();
  await dialog.getByRole("button", { name: /^Frist oder Aufgabe/ }).click();
  await dialog.getByRole("link", { name: "Sommerwerkstatt" }).click();
  await expect(page).toHaveURL(new RegExp(`/akten/${id}#fristen$`));
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Fristen und Aufgaben" })).toBeFocused();
  // The same page again: only the hash of the address changes.
  await capture(page).click();
  await dialog.getByRole("button", { name: /^Notiz/ }).click();
  await dialog.getByRole("link", { name: "Sommerwerkstatt" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("#record-notes")).toBeFocused();
  // And once more, where not even the hash does.
  await capture(page).click();
  await dialog.getByRole("button", { name: /^Notiz/ }).click();
  await dialog.getByRole("link", { name: "Sommerwerkstatt" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("#record-notes")).toBeFocused();

  for (const [name, path] of [
    [/^Treffer/, "/treffer/neu"],
    [/^Akte/, "/akten/neu"],
    [/^Beleg/, "/zahlungen"],
  ] as const) {
    await capture(page).click();
    await dialog.getByRole("link", { name }).click();
    await open(page, path);
    await expect(dialog).toHaveCount(0);
  }
});

test("Statusfilter steht in der Adresse, und ein Ladefehler lässt sich wiederholen", async ({
  page,
}) => {
  await setUp(page);
  await addRecord(page, "treffer", "Wiesenfonds");
  await page.goto("/treffer");
  await expect(page.getByText("Passung noch nicht geprüft")).toBeVisible();
  await page.getByRole("combobox", { name: "Status" }).selectOption("abgelehnt");
  await expect(page).toHaveURL(/status=abgelehnt/);
  await page.reload();
  await expect(page.getByRole("combobox", { name: "Status" })).toHaveValue("abgelehnt");
  await expect(page.getByRole("link", { name: "Wiesenfonds" })).toHaveCount(0);

  let broken = true;
  await page.route("**/api/treffer*", (route) =>
    broken ? route.fulfill({ status: 500, json: { error: "internal-detail" } }) : route.continue(),
  );
  await page.goto("/treffer");
  await expect(heading(page)).toHaveText("Die Treffer ließen sich nicht laden");
  await expect(page.getByText("internal-detail")).toHaveCount(0);
  await axe(page);
  expect(await tooSmall(page.locator("body"))).toEqual([]);
  broken = false;
  await page.getByRole("button", { name: "Erneut versuchen" }).click();
  await expect(heading(page)).toHaveText("Treffer");
  await expect(page.getByRole("link", { name: "Wiesenfonds" })).toBeVisible();
});

import { expect, type Locator, type Page, test } from "@playwright/test";
import { section, setUp } from "./application-steps.ts";
import { answer } from "./ask.ts";
import { axe } from "./axe.ts";
import { addEntry, addRecord, longName, post, tooSmall, unbroken } from "./design-steps.ts";
import { chooseRare, discardForm, nextStep, openForm, openTab } from "./record-steps.ts";

const phone = { width: 390, height: 844 };
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const main = (page: Page) => page.getByRole("main");

/** On a phone the bar at the bottom covers a part of the page. */
const expectInSight = async (page: Page, target: Locator) => {
  await expect(target).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const box = await target.boundingBox();
  const bar = await page.getByRole("navigation", { name: "Hauptnavigation" }).boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
};

/** The select for the idea of the fit is a filter, nothing in it gets saved. */
const expectNoForm = async (page: Page) => {
  await expect(page.locator("main form")).toHaveCount(0);
  await expect(page.locator("main input, main textarea")).toHaveCount(0);
};

const approved = async (page: Page, duties: string[] = []) => {
  const id = await addRecord(page, "akten", "Sommerwerkstatt", { status: "eingereicht" });
  await post(page, `/api/akten/${id}/status`, { version: 1, status: "bewilligt" });
  for (const title of duties)
    await post(page, `/api/akten/${id}/pflichten`, {
      kind: "zwischenbericht",
      title,
      due: null,
      requirements: "",
      includeReceipts: false,
      source: "",
    });
  await page.goto(`/akten/${id}`);
  return id;
};

test("Nächster Schritt steht am Handy ohne Scrollen, und kein Formular ist offen", async ({
  page,
}) => {
  await page.setViewportSize(phone);
  await setUp(page);
  const lead = await addRecord(page, "treffer", "Wiesenfonds", {
    deadlineState: "bekannt",
    deadline: "2099-05-01",
  });
  await page.goto(`/treffer/${lead}`);
  const step = nextStep(page);
  await expect(step).toContainText("Verfolgen oder ablehnen?");
  await expect(step).toContainText("Die Passung ist noch nicht geprüft.");
  await expect(step).toContainText("01.05.2099");
  await expectInSight(page, step);
  const follow = await step.getByRole("button", { name: "Verfolgen" }).boundingBox();
  const reject = await step.getByRole("button", { name: "Ablehnen" }).boundingBox();
  expect(reject?.y).toBe(follow?.y);
  await expectNoForm(page);
  expect(await tooSmall(main(page))).toEqual([]);

  const draft = await addRecord(page, "akten", "Sommerwerkstatt");
  await page.goto(`/akten/${draft}`);
  await expectInSight(page, step);
  await expect(page.getByRole("list", { name: "Stand der Akte" })).toContainText("Entwurf");
  await expectNoForm(page);
  expect(await tooSmall(main(page))).toEqual([]);

  await approved(page);
  await expect(step).toContainText("Pflichten aus dem Bescheid eintragen");
  await expectInSight(page, step);
  await expectNoForm(page);
  expect(await tooSmall(main(page))).toEqual([]);
});

test("Eingaben überstehen den Wechsel des Reiters", async ({ page }) => {
  await setUp(page);
  const lead = await addRecord(page, "treffer", "Wiesenfonds");
  await page.goto(`/treffer/${lead}`);
  const form = await openForm(section(page, "Passung"), "Neue Bedingung");
  const text = form.getByRole("textbox", { name: "Bedingung", exact: true });
  await text.fill("Der Verein hat eine Werkstatt");
  await openTab(page, "Unterlagen");
  await expect(text).toBeHidden();
  await openTab(page, "Passung");
  await expect(text).toHaveValue("Der Verein hat eine Werkstatt");

  const id = await addRecord(page, "akten", "Sommerwerkstatt");
  await page.goto(`/akten/${id}`);
  await button(page, "Notiz bearbeiten").click();
  const note = page.getByRole("textbox", { name: "Notizen" });
  await expect(note).toBeFocused();
  await note.fill("Ansprechperson anrufen");
  await openTab(page, "Verlauf");
  await openTab(page, "Überblick");
  await expect(note).toHaveValue("Ansprechperson anrufen");
  await button(page, "Notiz speichern").click();
  await expect(note).toHaveCount(0);
  await expect(page.locator("#record-notes")).toBeFocused();
  await expect(section(page, "Notizen")).toContainText("Ansprechperson anrufen");
  await expect(section(page, "Notizen").getByRole("status")).toHaveText("Gespeichert.");
});

test("Seltene Aktionen stehen im Menü und geben den Fokus weiter", async ({ page }) => {
  await setUp(page);
  const id = await addRecord(page, "akten", "Sommerwerkstatt");
  await page.goto(`/akten/${id}`);
  const more = button(page, "Weitere Aktionen");
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(more).toHaveAttribute("aria-expanded", "true");
  await axe(page);
  expect(await tooSmall(main(page))).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(button(page, "Entwurf verwerfen")).toHaveCount(0);
  await expect(more).toBeFocused();

  // With the keyboard: the form an entry opens takes the focus, and cancelling gives it back.
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(button(page, "Entwurf verwerfen")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Grund" })).toBeFocused();
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await button(page, "Abbrechen").click();
  await expect(page.locator("#next-step")).toBeFocused();

  await chooseRare(page, "Angaben bearbeiten");
  await expect(page.getByRole("textbox", { name: "Name der Förderung" })).toBeFocused();
  await expect(more).toHaveCount(0);
  await button(page, "Abbrechen").click();
  await expect(button(page, "Angaben bearbeiten")).toBeFocused();

  const reason = (await discardForm(page)).getByRole("textbox", { name: "Grund" });
  await expect(reason).toBeFocused();
  await reason.fill("Kein Platz mehr");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(nextStep(page)).toContainText("Dieser Entwurf ist verworfen");
  await expect(nextStep(page)).toContainText("Kein Platz mehr");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("Abschließen fragt nach und nennt offene Pflichten", async ({ page }) => {
  await setUp(page);
  await approved(page, ["Verwendungsnachweis"]);
  await chooseRare(page, "Abschließen");
  await answer(page, false, "Verwendungsnachweis", "nicht zurücksetzen");
  await expect(button(page, "Weitere Aktionen")).toBeFocused();
  await expect(main(page).getByText("Bewilligt", { exact: true }).first()).toBeVisible();

  // Fulfilled, the card itself offers to close the case, and still asks.
  await openTab(page, "Pflichten");
  const form = await openForm(
    section(page, "Pflichten"),
    "Verwendungsnachweis als anders erfüllt markieren",
  );
  await form.getByRole("textbox").fill("Per Post am Montag");
  await form.getByRole("button", { name: /markieren$/ }).click();
  await expect(form).toHaveCount(0);
  const reopen = button(page, "Verwendungsnachweis wieder öffnen");
  await reopen.click();
  await answer(page, false, "Verwendungsnachweis", "geht verloren");
  await expect(reopen).toBeFocused();
  await expect(section(page, "Pflichten")).toContainText("Per Post am Montag");
  await reopen.click();
  await answer(page, true, "Verwendungsnachweis");
  await expect(reopen).toHaveCount(0);
  await expect(section(page, "Pflichten")).not.toContainText("Per Post am Montag");

  await chooseRare(page, "Abschließen");
  await answer(page, true, "Verwendungsnachweis");
  await expect(nextStep(page)).toContainText("Diese Akte ist abgeschlossen");
  await expect(
    page.getByText("Diese Pflichten sind noch offen: Verwendungsnachweis"),
  ).toBeVisible();
  await expect(nextStep(page)).toContainText("1 Pflicht ist offen.");
  await axe(page);
});

test("Ohne offene Pflicht bietet die Karte das Abschließen an", async ({ page }) => {
  await setUp(page);
  const id = await approved(page, ["Verwendungsnachweis"]);
  const { obligations } = await (await page.request.get(`/api/akten/${id}/pflichten`)).json();
  const [duty] = obligations;
  await post(page, `/api/akten/${id}/pflichten/${duty.id}/erfuellt`, {
    version: duty.version,
    note: "Per Post",
  });
  await page.reload();
  const close = nextStep(page).getByRole("button", { name: "Abschließen" });
  await close.click();
  await answer(page, false, "nicht zurücksetzen");
  await expect(close).toBeFocused();
  await close.click();
  await answer(page, true);
  await expect(nextStep(page)).toContainText("Diese Akte ist abgeschlossen");
});

test("Nach einem neuen Status bleibt ein Menü offen, das du inzwischen geöffnet hast", async ({
  page,
}) => {
  await setUp(page);
  const id = await addRecord(page, "akten", "Gartenfest", { status: "eingereicht" });
  await page.goto(`/akten/${id}`);
  const granted = nextStep(page).getByRole("button", { name: "Als bewilligt markieren" });
  await granted.waitFor();
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**/api/akten/${id}`, async (route) => {
    await held;
    await route.continue();
  });
  const saved = page.waitForResponse(`**/api/akten/${id}/status`);
  await granted.click();
  await saved;
  const menu = page.getByRole("button", { name: "Weitere Aktionen" });
  await menu.click();
  release();
  await expect(nextStep(page)).toContainText("Pflichten aus dem Bescheid eintragen");
  await expect(menu).toBeFocused();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
});

test("Eine Idee zu lösen fragt nach", async ({ page }) => {
  await setUp(page);
  const lead = await addRecord(page, "treffer", "Wiesenfonds");
  const { idea } = await post(page, "/api/ideen", { title: "Sommerwerkstatt" });
  await page.goto(`/treffer/${lead}`);
  const fit = section(page, "Passung");
  const form = await openForm(fit, "Idee verknüpfen");
  await form.getByRole("combobox").selectOption(String(idea.id));
  await form.getByRole("button", { name: "Idee verknüpfen" }).click();
  const unlink = fit.getByRole("button", { name: "Verknüpfung mit „Sommerwerkstatt“ lösen" });
  await unlink.click();
  await answer(page, false, "Sommerwerkstatt", "später neu verknüpfen");
  await expect(unlink).toBeFocused();
  await expect(fit.getByRole("link", { name: "Sommerwerkstatt" })).toBeVisible();
  await unlink.click();
  await answer(page, true, "Sommerwerkstatt");
  await expect(fit.getByRole("link", { name: "Sommerwerkstatt" })).toHaveCount(0);
});

test("Bedingungen ohne Klärung stehen vor den erfüllten", async ({ page }) => {
  await setUp(page);
  const lead = await addRecord(page, "treffer", "Wiesenfonds");
  for (const text of ["Der Verein ist gemeinnützig", "Der Sitz liegt im Land"])
    await post(page, `/api/treffer/${lead}/bedingungen`, {
      kind: "verein",
      text,
      source: "Abschnitt 1",
    });
  await page.goto(`/treffer/${lead}`);
  const conditions = section(page, "Passung").locator("li h3");
  await expect(conditions).toHaveCount(2);
  const [first = "", second = ""] = await conditions.allTextContents();
  const item = section(page, "Passung")
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: first }) });
  await item.getByRole("button", { name: "Bewerten" }).click();
  await item.getByRole("combobox", { name: "Bewertung" }).selectOption("erfuellt");
  await item.getByRole("textbox", { name: "Begründung" }).fill("Bescheid liegt vor.");
  await item.getByRole("button", { name: "Bewertung speichern" }).click();
  await expect(item.getByRole("button", { name: "Bewertung ändern" })).toBeVisible();
  // Nothing moves away from under the person rating it, the order is for the next visit.
  await expect(conditions.first()).toHaveText(first);
  await page.reload();
  await expect(conditions).toHaveText([second, first]);
  await expect(nextStep(page)).toContainText("1 Bedingung ist noch unklar.");
});

test("Jeder Reiter passt mit langen Namen auf 360 px", async ({ page }) => {
  await setUp(page, { person: unbroken });
  await page.setViewportSize({ width: 360, height: 740 });
  const lead = await addRecord(page, "treffer", longName, { giver: unbroken });
  for (const text of [longName, unbroken])
    await post(page, `/api/treffer/${lead}/bedingungen`, { kind: "verein", text, source: text });
  const draft = await addRecord(page, "akten", unbroken, { giver: longName, notes: unbroken });
  await addEntry(page, draft, unbroken, "2020-04-01");
  const parts = async () => {
    const links = page.getByRole("navigation", { name: "Bereiche" }).getByRole("link");
    for (const link of await links.all()) {
      await link.click();
      const name = await link.textContent();
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width, String(name)).toBeLessThanOrEqual(360);
      expect(await tooSmall(main(page)), String(name)).toEqual([]);
    }
  };
  await page.goto(`/treffer/${lead}`);
  await parts();
  await page.goto(`/akten/${draft}`);
  await parts();
  await approved(page, [unbroken, longName]);
  await parts();
  // Opened by its address, a later tab must be in sight as well. Long names push the bar far down.
  // Its lowest pixel covers the line below the bar and does not count.
  await page.goto(`${new URL(page.url()).pathname}?bereich=zuordnungen`);
  const bar = page.getByRole("navigation", { name: "Bereiche" });
  await expect(bar).toBeVisible();
  await bar.evaluate((element) => window.scrollTo(0, element.getBoundingClientRect().top - 200));
  await expect(bar.getByRole("link", { name: "Zuordnungen" })).toBeInViewport({ ratio: 0.95 });
});

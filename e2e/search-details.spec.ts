import { expect, type Page, test } from "@playwright/test";
import { section, setUp } from "./application-steps.ts";
import { answer } from "./ask.ts";
import { openForm } from "./record-steps.ts";
import { funder, lead, passage, post, program, searchAssistant, source } from "./search-steps.ts";

const deadlineChange = (deadline: string) => ({
  group: "frist",
  value: {
    deadlineState: "bekannt",
    deadline,
    deadlineRule: null,
    deadlineFrom: null,
    deadlineFixed: true,
  },
});
const seed = async (page: Page) => {
  await setUp(page);
  const trefferId = await lead(page, program, source);
  const call = await searchAssistant(page);
  const propose = (change: object) =>
    call("aenderung_vorschlagen", {
      trefferId,
      passage,
      sourceUrl: source,
      checkedAt: "2020-01-02",
      change,
    });
  await propose(deadlineChange("2099-03-31"));
  return { trefferId, propose };
};
const slow = (page: Page, path: string) =>
  page.route(path, async (route) => {
    await new Promise((done) => setTimeout(done, 400));
    await route.continue();
  });

test("Fristart eines festen Stichtags heißt nicht unklar", async ({ page }) => {
  const { trefferId } = await seed(page);
  await page.goto(`/treffer/${trefferId}`);
  const kind = section(page, "Offene Änderungen")
    .locator("dt", { hasText: /^Fristart$/ })
    .last()
    .locator("+ dd");
  await expect(kind).toBeVisible();
  await expect(kind).toHaveText("Fester Stichtag");
});

test("Getippter Ablehnungsgrund überlebt einen ersetzten Vorschlag", async ({ page }) => {
  const { trefferId, propose } = await seed(page);
  await page.goto(`/treffer/${trefferId}`);
  const changes = section(page, "Offene Änderungen");
  const form = await openForm(changes, "Verwerfen: Frist");
  await form.getByRole("textbox").fill("Mein langer Grund");
  await propose(deadlineChange("2099-04-30"));
  await form.getByRole("button", { name: "Verwerfen" }).click();
  await expect(changes.getByRole("alert")).toBeVisible();
  await expect(page.getByText("Mein langer Grund")).toBeVisible();
});

test("Getippter Ablehnungsgrund warnt vor dem Verlassen", async ({ page }) => {
  const { trefferId } = await seed(page);
  await page.goto(`/treffer/${trefferId}`);
  const form = await openForm(section(page, "Offene Änderungen"), "Verwerfen: Frist");
  await form.getByRole("textbox").fill("Mein langer Grund");
  await page.getByRole("navigation").getByRole("link", { name: "Suche", exact: true }).click();
  await answer(page, false);
  await expect(page.getByRole("heading", { name: program, level: 1 })).toBeVisible();
});

test("Pausieren behält den Fokus", async ({ page }) => {
  await setUp(page);
  await page.goto("/suche");
  await slow(page, "**/api/suche/pause");
  await page.getByRole("button", { name: "Suche pausieren" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Die Suche ist pausiert.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Suche fortsetzen" })).toBeFocused();
});

test("Abgelehntes Speichern und Löschen einer Quelle behält den Fokus", async ({ page }) => {
  await setUp(page);
  await lead(page, program, source);
  await page.goto("/suche");
  await slow(page, "**/api/suche/quellen**");
  await slow(page, "**/api/suche/quellen/*");
  const sources = section(page, "Quellen");
  await sources.getByRole("button", { name: "Quelle hinzufügen" }).click();
  await sources.getByLabel("Adresse der Quelle").fill(source);
  const save = sources.getByRole("button", { name: "Quelle speichern" });
  await save.focus();
  await page.keyboard.press("Enter");
  await expect(sources.getByRole("alert")).toBeVisible();
  // The address is what has to change.
  await expect.soft(sources.getByLabel("Adresse der Quelle")).toBeFocused();
  await sources.getByRole("button", { name: "Abbrechen" }).click();
  await answer(page, true, "nicht gespeichert");
  const remove = sources.getByRole("button", { name: `Löschen: ${source}` });
  await remove.focus();
  await page.keyboard.press("Enter");
  await answer(page, true);
  await expect(sources.getByRole("alert")).toBeVisible();
  await expect.soft(remove).toBeFocused();
});

test("Nächste Prüfung bleibt nach neuem Rhythmus benannt", async ({ page }) => {
  await setUp(page);
  await lead(page, program, source);
  await page.goto("/suche");
  const sources = section(page, "Quellen");
  await sources.getByRole("button", { name: `Ändern: ${source}` }).click();
  await expect
    .soft(sources.getByRole("combobox", { name: "Fördergeber" }).locator("option:checked"))
    .toHaveText(funder);
  await sources.getByLabel("Geprüft am").fill("2026-12-31");
  await sources.getByLabel("Nächste Prüfung am").fill("2099-01-31");
  await sources.getByRole("button", { name: "Quelle speichern" }).click();
  await expect(sources.getByText("31.01.2099")).toBeVisible();
  await sources.getByRole("button", { name: `Ändern: ${source}` }).click();
  await sources.getByLabel("Prüfrhythmus").selectOption("woechentlich");
  await sources.getByRole("button", { name: "Quelle speichern" }).click();
  await expect(sources.getByText("Wöchentlich", { exact: true })).toBeVisible();
  const next = sources.locator("dt", { hasText: "Nächste Prüfung am" }).locator("+ dd");
  await expect(next).toHaveText("07.01.2027");
  await sources.getByRole("button", { name: `Ändern: ${source}` }).click();
  await sources.getByLabel("Prüfrhythmus").selectOption("aus");
  await sources.getByRole("button", { name: "Quelle speichern" }).click();
  await expect(next).toHaveText("Keine geplant");
});

test("Suche passt auf 320 px", async ({ page }) => {
  const { trefferId } = await seed(page);
  await post(page, "/api/suche/quellen", {
    url: `https://example.invalid/${"sehrlang".repeat(60)}`,
    giverId: null,
    rhythm: "monatlich",
    nextCheckOn: null,
  });
  await page.setViewportSize({ width: 320, height: 800 });
  for (const path of ["/suche", `/treffer/${trefferId}`]) {
    await page.goto(path);
    await expect(section(page, "Offene Änderungen").getByText(passage)).toBeVisible();
    if (path === "/suche")
      await section(page, "Quellen")
        .getByRole("button", { name: /^Ändern: .*sehrlang/ })
        .click();
    expect
      .soft(await page.evaluate(() => document.documentElement.scrollWidth), path)
      .toBeLessThanOrEqual(320);
  }
});

test("„Aus“ macht aus dem automatischen Datum keine Erinnerung", async ({ page }) => {
  await setUp(page);
  await lead(page, program, source);
  await page.goto("/suche");
  const sources = section(page, "Quellen");
  const edit = sources.getByRole("button", { name: `Ändern: ${source}` });
  const date = sources.getByLabel("Nächste Prüfung am");
  const rhythm = sources.getByLabel("Prüfrhythmus");
  await edit.click();
  await date.fill("2099-01-31");
  await sources.getByLabel("Geprüft am").fill("2026-12-31");
  await sources.getByRole("button", { name: "Quelle speichern" }).click();
  await edit.click();
  await rhythm.selectOption("aus");
  await expect(date).toHaveValue("");
  await rhythm.selectOption("monatlich");
  await expect(date).toHaveValue("2099-01-31");
  await rhythm.selectOption("aus");
  await date.fill("2099-02-28");
  await sources.getByRole("button", { name: "Quelle speichern" }).click();
  await expect(sources.getByText("28.02.2099")).toBeVisible();
});

test("Knöpfe mehrerer Vorschläge sind am Namen zu unterscheiden", async ({ page }) => {
  const { trefferId, propose } = await seed(page);
  const text = "Der Verein hat eine Werkstatt.";
  await propose({ group: "bedingung_neu", value: { kind: "verein", text, source: "Abschnitt 5" } });
  await page.goto(`/treffer/${trefferId}`);
  const changes = section(page, "Offene Änderungen");
  for (const name of ["Frist", `Neue Bedingung, Vereinsbedingung: ${text}`])
    for (const choice of ["Annehmen", "Verwerfen"])
      await expect(
        changes.getByRole("button", { name: `${choice}: ${name}`, exact: true }),
      ).toHaveCount(1);
});

const conditionText = "Der Verein hat eine Werkstatt.";
const seedCondition = async (page: Page) => {
  await setUp(page);
  const trefferId = await lead(page, program, source);
  const call = await searchAssistant(page);
  const propose = (kind: string) =>
    call("aenderung_vorschlagen", {
      trefferId,
      passage,
      sourceUrl: source,
      checkedAt: "2020-01-02",
      change: {
        group: "bedingung_neu",
        value: { kind, text: conditionText, source: "Abschnitt 5" },
      },
    });
  return { trefferId, call, propose };
};
const nextCheck = (page: Page) =>
  section(page, "Quellen").locator("dt", { hasText: "Nächste Prüfung am" }).locator("+ dd");

test("Annehmen eines veralteten Vorschlags verliert den Fokus nicht", async ({ page }) => {
  const { trefferId, propose } = await seedCondition(page);
  await propose("verein");
  await page.goto(`/treffer/${trefferId}`);
  const changes = section(page, "Offene Änderungen");
  const accept = changes.getByRole("button", { name: /^Annehmen/ });
  await expect(accept).toBeEnabled();
  // Somebody else adds the same condition meanwhile.
  await post(page, `/api/treffer/${trefferId}/bedingungen`, {
    kind: "verein",
    text: conditionText,
    source: "Abschnitt 5",
  });
  await accept.focus();
  await page.keyboard.press("Enter");
  await expect(changes.getByRole("alert")).toBeVisible();
  await expect(accept).toBeDisabled();
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");
  // A disabled button may still be the active element, but no longer takes keys.
  expect(await page.evaluate(() => document.activeElement?.matches(":disabled"))).toBe(false);
});

test("Quelle eines abgelehnten Programms verspricht keine Prüfung", async ({ page }) => {
  const { trefferId, call } = await seedCondition(page);
  await post(
    page,
    `/api/treffer/${trefferId}/status`,
    { version: 1, status: "abgelehnt", reason: "Passt nicht." },
    200,
  );
  // The next run does not get this source.
  expect((await call("suchauftrag_lesen", {})).sources).toEqual([]);
  await page.goto("/suche");
  await expect(nextCheck(page)).toBeVisible();
  await expect(nextCheck(page)).not.toHaveText("Beim nächsten Suchlauf");
});

test("Gleiche Bedingung für Verein und Vorhaben hat eigene Knopfnamen", async ({ page }) => {
  const { trefferId, propose } = await seedCondition(page);
  await propose("verein");
  await propose("projekt");
  await page.goto(`/treffer/${trefferId}`);
  const accept = section(page, "Offene Änderungen").getByRole("button", { name: /^Annehmen/ });
  await expect(accept).toHaveCount(2);
  const names = await accept.evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")));
  expect(new Set(names).size).toBe(2);
});

test("Ein selbst geleertes Prüfdatum kommt beim Rhythmuswechsel nicht zurück", async ({ page }) => {
  const { call } = await seedCondition(page);
  const [entry] = (await call("suchauftrag_lesen", {})).sources;
  await call("quellen_melden", {
    sources: [{ id: entry.id, result: "nicht_pruefbar", hash: null }],
  });
  await page.goto("/suche");
  const sources = section(page, "Quellen");
  await sources.getByRole("button", { name: `Ändern: ${source}` }).click();
  const date = sources.getByLabel("Nächste Prüfung am");
  await expect(date).not.toHaveValue("");
  await date.fill("");
  await sources.getByLabel("Prüfrhythmus").selectOption("woechentlich");
  await expect(date).toHaveValue("");
});

for (const [group, label] of [
  ["bedingung_geaendert", "Bedingung geändert"],
  ["bedingung_entfallen", "Bedingung entfallen"],
])
  test(`Knopf nennt eine Projektbedingung beim Namen: ${group}`, async ({ page }) => {
    const { trefferId, propose } = await seed(page);
    const text = "Das Vorhaben dauert ein Jahr.";
    const { condition } = await post(page, `/api/treffer/${trefferId}/bedingungen`, {
      kind: "projekt",
      text,
      source: "Abschnitt 5",
    });
    const value = { text: "Das Vorhaben dauert zwei Jahre.", source: "Abschnitt 5" };
    await propose({
      group,
      conditionId: condition.id,
      conditionVersion: condition.contentVersion,
      ...(group === "bedingung_geaendert" && { value }),
    });
    await page.goto(`/treffer/${trefferId}`);
    const shown = group === "bedingung_geaendert" ? value.text : text;
    await expect(
      section(page, "Offene Änderungen").getByRole("button", {
        name: `Annehmen: ${label}, Projektbedingung: ${shown}`,
        exact: true,
      }),
    ).toBeVisible();
  });

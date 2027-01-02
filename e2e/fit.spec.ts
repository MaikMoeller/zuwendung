import { expect, type Page, test } from "@playwright/test";
import { headers, section, setUp } from "./application-steps.ts";
import { answer } from "./ask.ts";
import { axe } from "./axe.ts";
import { openForm, openTab } from "./record-steps.ts";

const program = "Wiesenfonds";
const giver = "Beispielstiftung Wiese";
const idea = "Sommerwerkstatt";
const condition = "Der Verein ist gemeinnützig";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const nav = (page: Page, name: string) =>
  page.getByRole("navigation").getByRole("link", { name, exact: true });

/** Checks the narrowest supported width, which the shared check does not cover. */
const narrow = async (page: Page) => {
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
};
const check = async (page: Page) => {
  await axe(page);
  await narrow(page);
  await page.setViewportSize({ width: 1280, height: 900 });
};

const createLead = async (page: Page, name = program, funder = giver) => {
  const response = await page.request.post("/api/treffer", {
    headers,
    data: {
      name,
      giver: funder,
      kind: "Stiftung",
      sourceUrl: `https://example.invalid/${encodeURIComponent(name)}`,
      checkedAt: "2026-12-01",
      deadlineState: "unklar",
      deadline: null,
      amountState: "unklar",
      amountFromCents: null,
      amountToCents: null,
      rationale: "Passt vielleicht zur Werkstatt.",
    },
  });
  expect(response.status()).toBe(201);
  return String((await response.json()).row.id);
};

const registerPurposes = async (page: Page) => {
  const pending = section(page, "Beschlossen, noch nicht eingetragen");
  await expect(pending.getByRole("textbox")).toHaveCount(0);
  await pending.getByRole("button", { name: "Beschluss eintragen" }).click();
  await pending
    .getByRole("textbox", { name: "Beschlossene Satzungszwecke" })
    .fill("Förderung von Bildung, Jugend und Natur");
  await pending.getByRole("button", { name: "Beschluss speichern" }).click();
  await expect(pending.getByText("Gespeichert.")).toBeVisible();
  await expect(pending.getByRole("button", { name: "Beschluss ändern" })).toBeFocused();
  await pending.getByRole("button", { name: "Als eingetragen übernehmen" }).click();
  await pending.getByLabel("Eingetragen am").fill("2026-12-01");
  await pending.getByRole("button", { name: "Als eingetragen übernehmen" }).click();
  await answer(page, true, "ersetzen die bisherigen Satzungszwecke");
  await expect(pending.getByText("Zuletzt eingetragen am")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Satzungszwecke", exact: true })).toBeFocused();
  await expect(
    section(page, "Satzungszwecke").getByText("Förderung von Bildung, Jugend und Natur"),
  ).toBeVisible();
  await expect(pending.getByText("Kein neuer Beschluss.")).toBeVisible();
};

const mergeGiver = async (page: Page) => {
  const other = "Alte Wiesenstiftung";
  await createLead(page, "Altfonds", other);
  await nav(page, "Fördergeber").click();
  await page.getByRole("link", { name: giver }).click();
  const merge = section(page, "Fördergeber zusammenführen");
  await merge.getByRole("button", { name: "Fördergeber zusammenführen" }).click();
  await merge.getByRole("combobox").selectOption({ label: other });
  await merge.getByRole("button", { name: "Zusammenführen" }).click();
  await answer(page, true, other, "nicht zurücknehmen");
  await expect(merge.getByRole("heading", { name: "Fördergeber zusammenführen" })).toBeFocused();
  await expect(section(page, "Angaben zum Fördergeber")).toContainText(
    `Auch bekannt als: ${other}`,
  );
  await expect(page.getByRole("link", { name: "Altfonds", exact: true })).toBeVisible();
  await expect(
    section(page, "Quellen").getByRole("link", { name: "https://example.invalid/Altfonds" }),
  ).toBeVisible();
};

const fillProfile = async (page: Page) => {
  await nav(page, "Vereinsdaten").click();
  const purposes = section(page, "Satzungszwecke");
  await expect(purposes.getByText("Noch nichts eingetragen.")).toBeVisible();
  const text = purposes.getByRole("textbox", { name: "Text zu Satzungszwecke" });
  const edit = button(page, "Satzungszwecke ändern");
  await expect(text).toHaveCount(0);
  await edit.click();
  await expect(text).toBeFocused();
  await text.fill("Nur ein Versuch");
  await button(page, "Abbrechen").click();
  await answer(page, true, "nicht gespeichert");
  await expect(edit).toBeFocused();
  await edit.click();
  await expect(text).toHaveValue("");
  await text.fill("Förderung der Bildung");
  await button(page, "Satzungszwecke speichern").click();
  await expect(edit).toBeFocused();
  await expect(purposes.getByText("Gespeichert.")).toBeVisible();
  await button(page, "Freigeben: Satzungszwecke").click();
  await expect(purposes.getByText("Freigegeben", { exact: true })).toBeVisible();
  await button(page, "Freigabe zurückziehen: Satzungszwecke").click();
  await answer(page, false, "Die Suche mit KI liest das Feld dann nicht mehr");
  await expect(purposes.getByText("Freigegeben", { exact: true })).toBeVisible();
  await button(page, "Freigabe zurückziehen: Satzungszwecke").click();
  await answer(page, true);
  await expect(purposes.getByText("Nicht freigegeben")).toBeVisible();
  await button(page, "Freigeben: Satzungszwecke").click();
  await expect(purposes.getByText("Freigegeben", { exact: true })).toBeVisible();
  await edit.click();
  await text.fill("Förderung der Bildung und der Jugend");
  await button(page, "Satzungszwecke speichern").click();
  await expect(edit).toBeFocused();
  await expect(purposes.getByText("die Freigabe erloschen")).toBeVisible();
  await expect(purposes.getByText("Nicht freigegeben")).toBeVisible();
  await button(page, "Freigeben: Satzungszwecke").click();
  await expect(purposes.getByText("Freigegeben", { exact: true })).toBeVisible();
  await registerPurposes(page);
  await check(page);
  await page.getByRole("link", { name: "Verlauf", exact: true }).click();
  await expect(section(page, "Verlauf").getByRole("listitem").first()).toBeVisible();
  await check(page);
};

const createIdea = async (page: Page) => {
  await nav(page, "Ideen").click();
  await button(page, "Neue Idee").click();
  await page.getByRole("textbox", { name: "Titel der Idee" }).fill(idea);
  await button(page, "Idee anlegen").click();
  await expect(page.getByRole("heading", { level: 1, name: idea })).toBeVisible();
  const details = section(page, "Angaben zur Idee");
  await button(page, "Angaben ändern").click();
  await details.getByRole("textbox", { name: "Ziel", exact: true }).fill("Ferien mit Werkzeug");
  await details.getByRole("textbox", { name: "Gesamtkosten in Euro" }).fill("1.234,56");
  await button(page, "Idee speichern").click();
  await expect(button(page, "Angaben ändern")).toBeFocused();
  await expect(details.getByText("Gespeichert.")).toBeVisible();
  await button(page, "Freigeben: Ziel").click();
  // Taking it back asks first, as it does for the club details.
  const withdraw = button(page, "Freigabe zurückziehen: Ziel");
  await withdraw.click();
  await answer(page, false, "Ziel");
  await expect(withdraw).toBeFocused();
  await withdraw.click();
  await answer(page, true);
  await button(page, "Freigeben: Ziel").click();
  await expect(withdraw).toBeVisible();
  await check(page);
};

/** A change from elsewhere must neither be overwritten nor cost the typed text. */
const conflict = async (page: Page) => {
  const details = section(page, "Angaben zur Idee");
  await button(page, "Angaben ändern").click();
  const goal = details.getByRole("textbox", { name: "Ziel", exact: true });
  const other = await page.context().newPage();
  try {
    await other.goto(page.url());
    await button(other, "Angaben ändern").click();
    await other.getByRole("textbox", { name: "Ort", exact: true }).fill("Testwiese");
    await button(other, "Idee speichern").click();
    await expect(other.getByText("Gespeichert.")).toBeVisible();
  } finally {
    await other.close();
  }
  await goal.fill("Mein eigener Entwurf");
  await button(page, "Idee speichern").click();
  await expect(details.getByRole("alert")).toContainText("Jemand hat hier inzwischen");
  await expect(goal).toHaveValue("Mein eigener Entwurf");
  await button(page, "Idee speichern").click();
  await expect(details.getByText("Gespeichert.")).toBeVisible();
};

const rate = async (page: Page) => {
  const fit = section(page, "Passung");
  await expect(fit.getByText("Ob das Programm passt, ist unklar.")).toBeVisible();
  const link = await openForm(fit, "Idee verknüpfen");
  await link.getByRole("combobox").selectOption({ label: idea });
  await link.getByRole("button", { name: "Idee verknüpfen" }).click();
  await expect(fit.getByRole("link", { name: idea })).toBeVisible();
  const add = await openForm(fit, "Neue Bedingung");
  await add.getByRole("textbox", { name: "Bedingung", exact: true }).fill(condition);
  await add.getByRole("textbox", { name: "Fundstelle" }).fill("Richtlinie Abschnitt 1");
  await add.getByRole("button", { name: "Bedingung hinzufügen" }).click();
  await expect(fit.getByRole("heading", { name: condition })).toBeVisible();
  await expect(fit.getByText("Noch nicht bewertet.")).toBeVisible();
  await fit.getByRole("button", { name: "Bewerten", exact: true }).click();
  const rating = fit.getByRole("form", { name: `Bewertung zu „${condition}“` });
  await rating.getByRole("combobox", { name: "Bewertung" }).selectOption("erfuellt");
  await rating.getByRole("textbox", { name: "Begründung" }).fill("Bescheid liegt vor.");
  await rating.getByRole("button", { name: "Bewertung speichern" }).click();
  await expect(rating).toBeHidden();
  await expect(fit.getByText("1 erfüllt, 0 unklar, 0 Ausschlussgründe").first()).toBeVisible();
  await fit.getByRole("button", { name: "Bedingung ändern" }).click();
  const edit = fit.getByRole("form", { name: "Bedingung bearbeiten" });
  await edit.getByRole("textbox", { name: "Bedingung", exact: true }).fill(`${condition} heute`);
  await edit.getByRole("button", { name: "Bedingung speichern" }).click();
  await expect(fit.getByText("Seit der Bewertung geändert")).toBeVisible();
};

/** Contents changed under an open rating count only after the person has read them. */
const rateChanged = async (page: Page) => {
  const fit = section(page, "Passung");
  await fit.getByRole("button", { name: "Bewertung ändern" }).click();
  const rating = fit.getByRole("form", { name: `Bewertung zu „${condition} heute“` });
  await rating.getByRole("textbox", { name: "Begründung" }).fill("Neu gelesen.");
  const { version } = (await (await page.request.get("/api/profil")).json()).fields.find(
    ({ field }: { field: string }) => field === "sitz",
  );
  const data = { version, text: "Beispielort" };
  expect((await page.request.put("/api/profil/felder/sitz", { headers, data })).ok()).toBe(true);
  const save = rating.getByRole("button", { name: "Bewertung speichern" });
  await save.click();
  await expect(rating.getByText("haben sich geändert, seit du")).toBeVisible();
  // A second click must not pass the reloaded contents off as read.
  await save.click();
  await expect(rating.getByRole("alert")).toContainText("Bestätige zuerst");
  await expect(rating.getByRole("textbox", { name: "Begründung" })).toHaveValue("Neu gelesen.");
  await axe(page);
  await rating.getByRole("button", { name: "Ich habe den neuen Stand gelesen" }).click();
  await expect(rating.getByRole("alert")).toBeHidden();
  await save.click();
  await expect(rating).toBeHidden();
  await expect(fit.getByText("Neu gelesen.")).toBeVisible();
  await expect(fit.getByText("Seit der Bewertung geändert")).toBeHidden();
};

const describeProgram = async (page: Page) => {
  await openTab(page, "Angaben");
  const key = section(page, "Eckdaten");
  await key.getByRole("button", { name: "Eckdaten bearbeiten" }).click();
  await key.getByRole("textbox", { name: "Förderart" }).fill("Zuschuss");
  await key.getByRole("combobox", { name: "Fristart" }).selectOption("fest");
  await key.getByRole("button", { name: "Eckdaten speichern" }).click();
  await expect(key.getByText("Für diese Fristart brauchst du ein Datum.")).toBeVisible();
  await key.getByRole("combobox", { name: "Fristart" }).selectOption("jaehrlich");
  await key.getByLabel("Stichtag oder Fensterende").fill("2027-03-31");
  const rate = key.getByRole("textbox", { name: "Förderquote in Prozent" });
  await rate.fill("abc");
  await key.getByRole("button", { name: "Eckdaten speichern" }).click();
  await expect(key.getByText("Gib die Förderquote als ganze Zahl")).toBeVisible();
  await expect(rate).toHaveValue("abc");
  await rate.fill("80");
  await key.getByRole("button", { name: "Eckdaten speichern" }).click();
  await expect(key.getByText("Zuschuss")).toBeVisible();

  await openTab(page, "Unterlagen");
  const documents = section(page, "Unterlagen");
  const document = await openForm(documents, "Neue Unterlage");
  await document.getByRole("textbox", { name: "Name der Unterlage" }).fill("Satzung");
  await document.getByRole("textbox", { name: "Fundstelle" }).fill("Merkblatt");
  await document.getByRole("button", { name: "Unterlage hinzufügen" }).click();
  await expect(documents.getByRole("heading", { name: "Satzung" })).toBeVisible();

  const duties = section(page, "Erwartete Pflichten");
  const duty = await openForm(duties, "Neue Pflicht");
  await duty.getByRole("textbox", { name: "Titel" }).fill("Verwendungsnachweis");
  await duty.getByRole("textbox", { name: "Zeitpunkt" }).fill("Drei Monate nach Ende");
  await duty.getByRole("textbox", { name: "Fundstelle" }).fill("Merkblatt");
  await duty.getByRole("button", { name: "Pflicht hinzufügen" }).click();
  await expect(duties.getByRole("heading", { name: "Verwendungsnachweis" })).toBeVisible();
};

const prioritize = async (page: Page) => {
  await openTab(page, "Passung");
  const priority = section(page, "Priorität");
  await priority.getByRole("button", { name: "Priorität festlegen" }).click();
  await priority.getByRole("combobox", { name: "Priorität" }).selectOption("hoch");
  await priority.getByRole("textbox", { name: "Begründung" }).fill("Passt gut zur Werkstatt.");
  await priority.getByRole("button", { name: "Priorität speichern" }).click();
  await expect(priority.getByText("Gespeichert.")).toBeVisible();
  await openTab(page, "Verlauf");
  await expect(section(page, "Verlauf").getByText("Priorität gesetzt")).toBeVisible();
};

const maintainGiver = async (page: Page) => {
  await nav(page, "Fördergeber").click();
  await page.getByRole("link", { name: giver }).click();
  await expect(page.getByRole("heading", { level: 1, name: giver })).toBeVisible();
  const sources = section(page, "Quellen");
  await sources.getByRole("button", { name: "Quelle hinzufügen" }).click();
  const url = sources.getByRole("textbox", { name: "Adresse der Quelle" });
  await expect(url).toBeFocused();
  await url.fill("https://example.invalid/stiftung");
  await sources.getByLabel("Nächste Prüfung am").fill("2020-01-01");
  await sources.getByRole("button", { name: "Quelle speichern" }).click();
  await expect(sources.getByText("Gespeichert.")).toBeVisible();
  await expect(page.getByText("Quellenprüfung überfällig")).toBeVisible();
  const source = sources.getByRole("link", { name: "https://example.invalid/stiftung" });
  await expect(source).toHaveAttribute("rel", /noopener/);
  await check(page);
  await nav(page, "Fördergeber").click();
  await expect(page.getByText("Quellenprüfung überfällig")).toBeVisible();
  await check(page);
};

test("Verein, Ideen, Passung, Priorität und Fördergeber pflegen", async ({ page }) => {
  await setUp(page);
  const id = await createLead(page);
  await test.step("Verein ausfüllen und freigeben", () => fillProfile(page));
  await test.step("Idee anlegen und freigeben", () => createIdea(page));
  await test.step("Gleichzeitige Änderung", () => conflict(page));
  await test.step("Programm bewerten", async () => {
    await page.goto(`/treffer/${id}`);
    await rate(page);
    await rateChanged(page);
    await describeProgram(page);
    await prioritize(page);
    for (const part of ["Passung", "Angaben", "Unterlagen", "Verlauf"]) {
      await openTab(page, part);
      await check(page);
    }
  });
  await test.step("Trefferliste", async () => {
    await nav(page, "Treffer").click();
    await expect(page.getByRole("columnheader", { name: "Priorität" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "hoch", exact: true })).toBeVisible();
    await check(page);
  });
  await test.step("Fördergeber", () => maintainGiver(page));
  await test.step("Fördergeber zusammenführen", () => mergeGiver(page));
});

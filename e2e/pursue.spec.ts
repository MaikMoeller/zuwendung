import { expect, type Page, test } from "@playwright/test";
import {
  addText,
  approve,
  chooseWay,
  headers,
  openApplication,
  openPart,
  section,
  setUp,
  waiveCosts,
} from "./application-steps.ts";
import { axe } from "./axe.ts";
import { nextStep, openForm, openTab } from "./record-steps.ts";

const program = "Wiesenfonds";
const idea = "Sommerwerkstatt";
const exclusion = "Die Werkstatt braucht einen festen Raum";

const post = async (page: Page, path: string, data: object = {}) => {
  const response = await page.request.post(path, { headers, data });
  expect(response.ok(), `${path} ${await response.text()}`).toBe(true);
  return response.json();
};
const put = async (page: Page, path: string, data: object = {}) => {
  const response = await page.request.put(path, { headers, data });
  expect(response.ok(), `${path} ${await response.text()}`).toBe(true);
  return response.json();
};

const createLead = async (page: Page) => {
  const body = await post(page, "/api/treffer", {
    name: program,
    giver: "Beispielstiftung Wiese",
    kind: "Stiftung",
    sourceUrl: "https://example.invalid/wiese",
    checkedAt: "2026-12-01",
    deadlineState: "unklar",
    deadline: null,
    amountState: "unklar",
    amountFromCents: null,
    amountToCents: null,
    rationale: "Passt vielleicht zur Werkstatt.",
  });
  return String(body.row.id);
};

/** An idea linked to the programme, with a project condition that rules it out. */
const excludedIdea = async (page: Page, lead: string) => {
  const created = await post(page, "/api/ideen", { title: idea });
  const ideaId = String(created.row?.id ?? created.idea?.id ?? created.id);
  await put(page, `/api/treffer/${lead}/ideen/${ideaId}`);
  const { condition } = await post(page, `/api/treffer/${lead}/bedingungen`, {
    kind: "projekt",
    text: exclusion,
    source: "Richtlinie Abschnitt 2",
  });
  await put(page, `/api/treffer/${lead}/bedingungen/${condition.id}/bewertung`, {
    ideaId,
    rating: "nicht_erfuellt",
    reason: "Noch kein Raum.",
    version: null,
    conditionVersion: 1,
    subjectVersion: 1,
  });
};

const followForm = (page: Page) => page.getByRole("form", { name: "Verfolgen" });
const submitFollow = (page: Page) =>
  followForm(page).getByRole("button", { name: "Verfolgen und Akte öffnen" }).click();
const caseHeading = (page: Page) =>
  expect(page.getByRole("heading", { level: 1, name: program })).toBeVisible();

test("Verfolgen mit Idee, zweite Akte und Ausschluss", async ({ page }) => {
  await setUp(page);
  const lead = await createLead(page);
  await excludedIdea(page, lead);

  await test.step("Erste Akte ohne Idee", async () => {
    await page.goto(`/treffer/${lead}`);
    await openTab(page, "Verlauf");
    await expect(section(page, "Akten").getByText("Noch keine Akte.")).toBeVisible();
    await nextStep(page).getByRole("button", { name: "Verfolgen" }).click();
    await submitFollow(page);
    await expect(page).toHaveURL(/\/akten\//);
    await caseHeading(page);
    await openTab(page, "Passung");
    await expect(section(page, "Idee")).toContainText("Ohne Idee");
  });

  await test.step("Zweite Akte braucht Bestätigung und Begründung", async () => {
    await page.goto(`/treffer/${lead}`);
    await openTab(page, "Verlauf");
    await expect(section(page, "Akten").getByText("Ohne Idee").first()).toBeVisible();
    await section(page, "Akten").getByRole("button", { name: "Weitere Akte anlegen" }).click();
    const form = followForm(page);
    await form.getByRole("combobox", { name: "Verknüpfte Idee" }).selectOption({ label: idea });
    await form.getByRole("combobox", { name: "Frist" }).selectOption("bekannt");
    await form.getByLabel("Datum der Frist").fill("2027-05-31");
    await submitFollow(page);
    await expect(form.getByText("Zu diesem Programm laufen schon Akten.")).toBeVisible();
    await expect(form.getByRole("link", { name: program })).toBeVisible();
    const confirm = form.getByRole("checkbox", { name: "Ich lege bewusst eine weitere Akte an" });
    await confirm.check();
    await submitFollow(page);
    await expect(form.getByText("Es gibt Ausschlussgründe.")).toBeVisible();
    await expect(form).toContainText(`${exclusion} (Fundstelle: Richtlinie Abschnitt 2`);
    await expect(confirm).toBeChecked();
    await expect(form.getByLabel("Datum der Frist")).toHaveValue("2027-05-31");
    await axe(page);
    await form
      .getByRole("textbox", { name: /Warum verfolgst du trotzdem/ })
      .fill("Raum ist zugesagt.");
    await submitFollow(page);
    await expect(page).toHaveURL(/\/akten\//);
    await caseHeading(page);
  });

  await test.step("Akte zeigt Idee und Passung nur zum Lesen", async () => {
    await openTab(page, "Passung");
    await expect(section(page, "Idee").getByRole("link", { name: idea })).toBeVisible();
    const fit = section(page, "Passung");
    await expect(fit).toContainText(exclusion);
    await expect(fit).toContainText("Noch kein Raum.");
    await expect(fit.getByRole("button")).toHaveCount(0);
    await axe(page);
    await page.getByRole("link", { name: "Antrag öffnen" }).click();
    await openPart(page, "Fragen");
    await expect(section(page, "Fragen")).toContainText(
      `Ausschlussgrund klären: ${exclusion} (Fundstelle: Richtlinie Abschnitt 2)`,
    );
  });

  await test.step("Programm listet beide Akten", async () => {
    await page.goto(`/treffer/${lead}`);
    await openTab(page, "Verlauf");
    const cases = section(page, "Akten");
    await expect(cases.getByRole("heading", { name: program })).toHaveCount(2);
    await expect(cases.getByRole("link", { name: `Idee: ${idea}` })).toBeVisible();
    await axe(page);
  });
});

const dutyNames = ["Zwischenstand", "Verwendungsnachweis", "Pressebericht"] as const;

const addDuties = async (page: Page, lead: string) => {
  for (const title of dutyNames)
    await post(page, `/api/treffer/${lead}/programmpflichten`, {
      kind: "zwischenbericht",
      title,
      timing: "Nach dem Ende",
      source: "Merkblatt",
      requirements: "Kurzer Text",
      includeReceipts: false,
    });
};

/** The way through the application to a case that was approved. */
const approveCase = async (page: Page, id: string) => {
  await openApplication(page, id);
  await chooseWay(page, "post");
  await addText(page, "Ziel", "Wir bauen Nistkästen.");
  await waiveCosts(page);
  await approve(page);
  const submit = section(page, "Paket zum Einreichen").locator('button[type="submit"]');
  await submit.click();
  await expect(submit).toBeHidden();
  await page.goto(`/akten/${id}`);
  await page.getByRole("button", { name: "Als bewilligt markieren" }).click();
  await nextStep(page).getByRole("link", { name: "Zum Pflichtenabgleich" }).click();
  await expect(page.getByRole("heading", { name: "Pflichtenabgleich" })).toBeFocused();
};

test("Pflichtenabgleich mit allen drei Entscheidungen", async ({ page }) => {
  await setUp(page);
  const lead = await createLead(page);
  await addDuties(page, lead);
  const { row } = await (await page.request.get(`/api/treffer/${lead}`)).json();
  const { akteId } = await post(page, `/api/treffer/${lead}/akten`, {
    version: row.version,
    ideaId: null,
    deadlineState: "unklar",
    deadline: null,
  });
  await approveCase(page, String(akteId));

  const matching = section(page, "Pflichtenabgleich");
  const [first, second, third] = dutyNames;
  const adopt = await openForm(matching, `Übernehmen: ${first}`);
  await expect(adopt.getByLabel("Datum aus dem Bescheid (leer heißt unklar)")).toHaveValue("");
  await expect(adopt.getByLabel("Fundstelle im Bescheid")).toHaveValue("");
  await axe(page);

  await test.step("Übernehmen", async () => {
    await adopt.getByLabel("Fundstelle im Bescheid").fill("Bescheid Seite 2");
    await adopt.getByRole("button", { name: `Übernehmen: ${first}` }).click();
    await expect(matching.getByText("Übernommen", { exact: true })).toBeVisible();
    await expect(section(page, "Pflichten")).toContainText(first);
  });

  await test.step("Geändert übernehmen", async () => {
    const form = await openForm(matching, `Übernehmen: ${second}`);
    await form.getByLabel("Datum aus dem Bescheid (leer heißt unklar)").fill("2027-06-30");
    await form.getByLabel("Fundstelle im Bescheid").fill("Bescheid Seite 3");
    await form.getByRole("button", { name: `Vorher ändern: ${second}` }).click();
    await form.getByRole("textbox", { name: "Titel" }).fill("Schlussnachweis");
    // Someone changes the announced title meanwhile, so the person has to decide first.
    const { obligations } = await (await page.request.get(`/api/treffer/${lead}/passung`)).json();
    const duty = obligations.find(({ title }: { title: string }) => title === second);
    await put(page, `/api/treffer/${lead}/programmpflichten/${duty.id}`, {
      kind: duty.kind,
      title: `${second} neu`,
      timing: duty.timing,
      source: duty.source,
      requirements: duty.requirements,
      includeReceipts: duty.includeReceipts,
      version: duty.version,
    });
    await form.getByRole("button", { name: `Geändert übernehmen: ${second}` }).click();
    const renamed = matching.getByRole("form", { name: `Übernehmen: ${second} neu` });
    await expect(renamed.getByText("Jemand hat hier inzwischen etwas anderes")).toBeVisible();
    await renamed.getByRole("button", { name: `Geändert übernehmen: ${second} neu` }).click();
    await expect(matching.getByRole("alert")).toContainText("Entscheide zuerst");
    await expect(matching.getByText("Geändert übernommen", { exact: true })).toHaveCount(0);
    await renamed.getByRole("button", { name: "Meine Eingabe behalten" }).click();
    await renamed.getByRole("button", { name: `Geändert übernehmen: ${second} neu` }).click();
    await expect(matching.getByText("Geändert übernommen", { exact: true })).toBeVisible();
    await expect(section(page, "Pflichten")).toContainText("Schlussnachweis");
  });

  await test.step("Verwerfen und wieder öffnen", async () => {
    const discard = async () => {
      const form = await openForm(matching, `Verwerfen: ${third}`);
      await form
        .getByRole("textbox", { name: "Begründung fürs Verwerfen" })
        .fill("Nicht verlangt.");
      await form.getByRole("button", { name: `Verwerfen: ${third}` }).click();
      await expect(matching.getByText("Verworfen", { exact: true })).toBeVisible();
      await expect(matching.getByText("Nicht verlangt.")).toBeVisible();
    };
    await discard();
    await matching.getByRole("button", { name: `Wieder öffnen: ${third}` }).click();
    await expect(
      matching.getByRole("button", { name: `Übernehmen: ${third}`, exact: true }),
    ).toBeVisible();
    await discard();
    await axe(page);
    await openTab(page, "Verlauf");
    const history = section(page, "Verlauf");
    await expect(history.getByText("Erwartete Pflicht verworfen").first()).toBeVisible();
    await expect(history.getByText("Verworfene Pflicht wieder geöffnet")).toBeVisible();
    await axe(page);
  });
});

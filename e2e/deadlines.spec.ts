import { expect, type Page, test } from "@playwright/test";
import { headers, pdf, section, setUp } from "./application-steps.ts";
import { answer } from "./ask.ts";
import { axe } from "./axe.ts";
import { discardDraft, discardForm, openForm, openTab } from "./record-steps.ts";

const caseName = "Sommerwerkstatt";
const person = "Testperson Alpha";
const report = "Zwischenbericht";
const task = "Fotos sammeln";

const addCase = async (page: Page, status: "entwurf" | "eingereicht") => {
  const response = await page.request.post("/api/akten", {
    headers,
    data: {
      name: caseName,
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
      status,
    },
  });
  expect(response.status()).toBe(201);
  return String((await response.json()).row.id);
};

const entries = (page: Page) => section(page, "Fristen und Aufgaben");
const newEntry = (page: Page) => entries(page).getByRole("form", { name: "Neuer Eintrag" });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

const add = async (page: Page, kind: "frist" | "aufgabe", title: string, due: string) => {
  const form = (await newEntry(page).isVisible())
    ? newEntry(page)
    : await openForm(entries(page), "Neuer Eintrag");
  await form.getByRole("combobox", { name: "Art" }).selectOption(kind);
  await form.getByLabel("Titel").fill(title);
  await form.getByLabel(/^Datum/).fill(due);
  await form.getByRole("button", { name: "Eintrag anlegen" }).click();
  await expect(entries(page).getByRole("heading", { level: 3, name: title })).toBeVisible();
  // The form is done and gives the focus back to the button that opens an empty one.
  await expect(form).toHaveCount(0);
  await expect(button(page, "Neuer Eintrag")).toBeFocused();
};

const assignCase = async (page: Page) => {
  const assignee = section(page, "Zuständig");
  await assignee.getByRole("button", { name: "Zuständigkeit ändern" }).click();
  await expect(assignee.getByRole("combobox")).toHaveValue("");
  await assignee.getByRole("combobox").selectOption({ label: person });
  await button(page, "Zuständige Person speichern").click();
  await expect(assignee.getByRole("combobox")).toHaveCount(0);
  await expect(assignee.getByRole("status")).toHaveText("Gespeichert.");
  await expect(assignee.getByRole("button", { name: "Zuständigkeit ändern" })).toBeFocused();
};

const move = async (page: Page, title: string, due: string) => {
  await button(page, `${title} ändern`).click();
  const form = entries(page).getByRole("form", { name: `${title} ändern` });
  await form.getByLabel(/^Datum/).fill(due);
  await form.getByRole("button", { name: "Eintrag speichern" }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 3, name: title })).toBeFocused();
};

test("Frist und Aufgabe anlegen, zuordnen, verschieben, erledigen und filtern", async ({
  page,
}) => {
  await setUp(page);
  const id = await addCase(page, "entwurf");
  await page.goto(`/akten/${id}`);
  await expect(entries(page).getByText("Es gibt noch keine Fristen oder Aufgaben.")).toBeVisible();
  await assignCase(page);
  await openForm(entries(page), "Neuer Eintrag");
  await expect(newEntry(page).getByRole("combobox", { name: "Zuständig" })).not.toHaveValue("");
  await add(page, "frist", report, "2099-03-01");
  await openForm(entries(page), "Neuer Eintrag");
  await newEntry(page)
    .getByRole("combobox", { name: "Zuständig" })
    .selectOption({ label: "niemand eingetragen" });
  await add(page, "aufgabe", task, "");

  await page.goto("/");
  const next = section(page, "Zu erledigen");
  await expect(next.getByText(report)).toBeVisible();
  await expect(
    next.getByRole("link", { name: new RegExp(`${report}.*${caseName}`) }),
  ).toBeVisible();
  await axe(page);

  await page.goto(`/akten/${id}`);
  await move(page, report, "2020-04-01");
  await expect(entries(page).getByText("Abgelaufen am", { exact: false })).toBeVisible();
  await axe(page);
  await page.goto("/");
  // Overdue entries used to vanish here. They come first, until someone takes care of them.
  await expect(next.getByRole("listitem").first()).toContainText(report);
  await expect(next.getByText("Seit 01.04.2020 überfällig")).toBeVisible();

  await page.getByRole("navigation").getByRole("link", { name: "Fristen" }).click();
  const open = section(page, "Offene Fristen und Aufgaben");
  // A second status tells what was ticked off.
  const count = open.getByRole("status").filter({ hasText: "Offene Einträge" });
  await expect(count).toHaveText("Offene Einträge: 2");
  await axe(page);
  const filter = open.getByRole("combobox", { name: "Zuständig" });
  await filter.selectOption({ label: "niemand eingetragen" });
  await expect(page).toHaveURL(/person=niemand/);
  await expect(count).toHaveText("Offene Einträge: 1");
  await expect(open.getByText(task, { exact: true })).toBeVisible();
  await page.reload();
  await expect(filter).toHaveValue("niemand");
  await filter.selectOption({ label: person });
  await expect(open.getByText(report, { exact: true })).toBeVisible();
  await expect(open.getByText(task, { exact: true })).toHaveCount(0);

  await page.goto(`/akten/${id}`);
  await button(page, `${task} erledigen`).click();
  await expect(page.getByRole("heading", { level: 3, name: task })).toBeFocused();
  await expect(entries(page).getByText(/^Erledigt am .* von Testperson Alpha$/)).toBeVisible();
  await expect(button(page, `${task} ändern`)).toHaveCount(0);
  await button(page, `${task} wieder öffnen`).click();
  await expect(button(page, `${task} ändern`)).toBeVisible();
  await button(page, `${task} löschen`).click();
  await answer(page, false);
  await expect(page.getByRole("heading", { level: 3, name: task })).toBeVisible();
  await button(page, `${task} löschen`).click();
  await answer(page, true);
  await expect(page.getByRole("heading", { level: 3, name: task })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Fristen und Aufgaben" })).toBeFocused();
  await openTab(page, "Verlauf");
  const history = section(page, "Verlauf");
  await expect(history.getByText(task).first()).toBeVisible();

  await discardDraft(page, "Testgrund für das Verwerfen");
  await openTab(page, "Überblick");
  await expect(entries(page).getByText("Die Akte ist verworfen.", { exact: false })).toBeVisible();
  await expect(newEntry(page)).toHaveCount(0);
  await expect(button(page, "Neuer Eintrag")).toHaveCount(0);
  await expect(button(page, `${report} ändern`)).toHaveCount(0);
  await axe(page);
});

test("Eingaben bleiben bei Konflikt und Netzfehler stehen", async ({ page, context }) => {
  await setUp(page);
  const id = await addCase(page, "entwurf");
  await page.goto(`/akten/${id}`);
  await add(page, "frist", report, "2099-03-01");
  const other = await context.newPage();
  try {
    await other.goto(page.url());
    await button(other, `${report} ändern`).click();
    const mine = entries(other).getByRole("form", { name: `${report} ändern` });
    await mine.getByLabel("Notiz").fill("Meine Notiz");
    await move(page, report, "2099-04-01");
    const save = mine.getByRole("button", { name: "Eintrag speichern" });
    await save.click();
    await expect(mine.getByRole("alert")).toContainText("inzwischen etwas geändert");
    await expect(mine.getByLabel("Notiz")).toHaveValue("Meine Notiz");
    await expect(mine.getByLabel(/^Datum/)).toHaveValue("2099-04-01");
    await save.click();
    await expect(mine).toHaveCount(0);
    await expect(entries(other).getByText("Meine Notiz")).toBeVisible();
  } finally {
    await other.close();
  }

  await page.route(`**/api/akten/${id}/fristen`, (route) => route.abort());
  const form = await openForm(entries(page), "Neuer Eintrag");
  await form.getByLabel("Titel").fill(task);
  await form.getByLabel(/^Datum/).fill("2099-05-01");
  await form.getByRole("button", { name: "Eintrag anlegen" }).click();
  await expect(form.getByRole("alert")).toContainText("Vielleicht ist der Eintrag schon angelegt");
  await expect(form.getByLabel("Titel")).toHaveValue(task);
});

test("Bescheid mit Datei eintragen", async ({ page }) => {
  await setUp(page);
  const id = await addCase(page, "eingereicht");
  await page.goto(`/akten/${id}`);
  const notice = section(page, "Bescheid");
  await expect(notice).toHaveCount(0);
  await button(page, "Als bewilligt markieren").click();
  await openTab(page, "Bescheid");
  await expect(notice.getByText("Unklar").first()).toBeVisible();
  await button(page, "Bescheid bearbeiten").click();
  await notice.getByLabel("Bewilligter Betrag (Euro)").fill("1.234,56");
  await notice.getByLabel("Bescheiddatum").fill("2026-12-31");
  await notice.getByLabel("Aktenzeichen").fill("TEST-1");
  await notice.getByLabel("Projektzeitraum von").fill("2099-02-01");
  await notice.getByLabel("Projektzeitraum bis").fill("2099-01-01");
  await button(page, "Bescheid speichern").click();
  await expect(notice.getByRole("alert")).toContainText("endet vor seinem Beginn");
  await expect(notice.getByLabel("Aktenzeichen")).toHaveValue("TEST-1");
  await notice.getByLabel("Projektzeitraum bis").fill("2099-03-01");
  await button(page, "Bescheid speichern").click();
  await expect(button(page, "Bescheid bearbeiten")).toBeFocused();
  await expect(notice).toContainText("1.234,56");
  await expect(notice).toContainText("TEST-1");
  await notice.getByRole("button", { name: "Datei zum Bescheid hochladen" }).click();
  await notice.getByLabel("Datei auswählen").setInputFiles({
    name: "bescheid.pdf",
    mimeType: "application/pdf",
    buffer: pdf("Bescheid"),
  });
  await notice.getByRole("button", { name: "Hochladen" }).click();
  await expect(notice.getByRole("link", { name: "bescheid.pdf" })).toBeVisible();
  await expect(notice.getByRole("button", { name: "Datei zum Bescheid hochladen" })).toBeFocused();
  await axe(page);
  await button(page, "bescheid.pdf entfernen").click();
  await answer(page, true);
  await expect(notice.getByRole("link", { name: "bescheid.pdf" })).toHaveCount(0);
});

const draftPage = async (page: Page) => {
  await setUp(page);
  const id = await addCase(page, "entwurf");
  await page.goto(`/akten/${id}`);
  return id;
};
const reasonField = (page: Page) => page.getByRole("textbox", { name: "Grund", exact: true });

test("Verwerfen der Akte sichert offene Eingaben", async ({ page }) => {
  await draftPage(page);
  await openForm(entries(page), "Neuer Eintrag");
  await newEntry(page).getByLabel("Titel").fill(task);
  await newEntry(page).getByLabel("Notiz").fill("Noch nicht gespeichert");
  await discardDraft(page, "Testgrund für das Verwerfen");
  await expect(newEntry(page)).toHaveCount(0);
  const left = page.locator("section", { has: page.locator("#eingaben") });
  await expect(left).toContainText(task);
  await expect(left).toContainText("Noch nicht gespeichert");
  await expect(page.locator("#eingaben")).toBeFocused();
});

test("Grund bleibt beim Neuladen, Zuständig wartet auf das Aktenformular", async ({ page }) => {
  await draftPage(page);
  await discardForm(page);
  await reasonField(page).fill("Angefangener Grund");
  await assignCase(page);
  await expect(reasonField(page)).toHaveValue("Angefangener Grund");

  await button(page, "Zuständigkeit ändern").click();
  await openTab(page, "Angaben");
  await button(page, "Angaben bearbeiten").click();
  await openTab(page, "Überblick");
  const save = button(page, "Zuständige Person speichern");
  await expect(save).toHaveAttribute("aria-disabled", "true");
  await expect(save).toHaveAccessibleDescription(/Formular der Akte/);
  await openTab(page, "Angaben");
  await button(page, "Abbrechen").filter({ visible: true }).last().click();
  await openTab(page, "Überblick");
  await expect(save).toHaveAttribute("aria-disabled", "false");
});

test("Gespeichert, aber nicht geladen, und danach neu geladen", async ({ page }) => {
  const id = await draftPage(page);
  const state = `**/api/akten/${id}`;
  const assignee = section(page, "Zuständig");
  // Block only the reload: the first load must be done, or the page never shows the case
  await button(page, "Zuständigkeit ändern").click();
  await expect(assignee.getByRole("combobox")).toHaveValue("");
  await page.route(state, (route) => route.abort());
  await assignee.getByRole("combobox").selectOption({ label: person });
  await button(page, "Zuständige Person speichern").click();
  await expect(assignee.getByRole("alert")).toContainText("Gespeichert, aber");
  await expect(assignee.getByRole("combobox")).not.toHaveValue("");
  await page.unroute(state);
  await button(page, "Stand neu laden").click();
  await expect(button(page, "Stand neu laden")).toHaveCount(0);
  await expect(assignee.getByText("Ungespeicherte Eingaben.")).toHaveCount(0);
  await expect(assignee.getByRole("combobox")).not.toHaveValue("");
});

test("Verlorene Antwort beim Anlegen wird als unklar gemeldet", async ({ page }) => {
  const id = await draftPage(page);
  const sent = { count: 0 };
  await page.route(`**/api/akten/${id}/fristen`, async (route) => {
    sent.count++;
    await route.fetch();
    await route.abort();
  });
  const form = await openForm(entries(page), "Neuer Eintrag");
  await form.getByLabel("Titel").fill(task);
  await form.getByRole("combobox", { name: "Art" }).selectOption("aufgabe");
  await form.getByRole("button", { name: "Eintrag anlegen" }).click();
  await expect(form.getByRole("alert")).toContainText("Vielleicht ist der Eintrag schon angelegt");
  await expect(entries(page).getByRole("heading", { level: 3, name: task })).toBeVisible();
  await expect(form.getByLabel("Titel")).toHaveValue(task);
  expect(sent.count).toBe(1);
});

test("Zustand von Mails und Kalender, ungeklärte Mail bestätigen", async ({ page }) => {
  await setUp(page);
  const mail = {
    id: "mail-1",
    kind: "morgen",
    status: "uncertain",
    subject: "Nicht zugeordnet: 1 Frist",
    body: "Zwischenbericht, Sommerwerkstatt, noch 7 Tage.",
    createdAt: Date.UTC(2026, 6, 31, 6),
  };
  const open = { confirmed: false };
  await page.route("**/api/fristen", (route) =>
    route.fulfill({
      json: {
        today: "2026-12-31",
        people: [],
        rows: [],
        status: {
          mail: "problem",
          lastSentAt: null,
          calendar: "problem",
          mails: open.confirmed ? [] : [mail],
        },
      },
    }),
  );
  await page.route("**/api/erinnerungen/mail-1/bestaetigen", (route) => {
    open.confirmed = true;
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto("/fristen");
  const channels = section(page, "Mails und Kalender");
  await expect(channels.getByText("Problem", { exact: true })).toHaveCount(2);
  await expect(channels.getByText(mail.body)).toBeVisible();
  await axe(page);
  await button(page, `${mail.subject} bestätigen`).click();
  await expect(channels.getByText(mail.body)).toHaveCount(0);
  await expect(channels.getByRole("status")).toHaveText("Bestätigt.");
  await expect(page.getByRole("heading", { name: "Mails und Kalender" })).toBeFocused();
  await axe(page);
});

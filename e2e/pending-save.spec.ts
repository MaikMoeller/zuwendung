import { expect, type Page, test } from "@playwright/test";
import {
  addText,
  approve,
  chooseWay,
  headers,
  openApplication,
  setUp,
  waiveCosts,
} from "./application-steps.ts";
import { addRecord, heading, post } from "./design-steps.ts";
import { hold } from "./payment-steps.ts";
import { discardForm, openTab } from "./record-steps.ts";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

const openCase = async (page: Page) => {
  await setUp(page);
  const id = await addRecord(page, "akten", "Werkstatt");
  await page.goto(`/akten/${id}`);
  return id;
};

/** A save that is on its way can no longer be stopped, so the page must not claim it. */
const expectNoWayBack = async (page: Page) => {
  const cancel = button(page, "Abbrechen");
  await expect(cancel).toHaveAttribute("aria-disabled", "true");
  await cancel.click({ force: true });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(cancel).toBeVisible();
};

test("details cannot be cancelled while they are saved", async ({ page }) => {
  const id = await openCase(page);
  await openTab(page, "Angaben");
  await button(page, "Angaben bearbeiten").click();
  await page.getByLabel("Name der Förderung").fill("Holzwerkstatt");
  const slow = await hold(page, `**/api/akten/${id}`);
  await button(page, "Speichern").click();
  await slow.arrived;
  await expectNoWayBack(page);
  slow.release();
  await expect(heading(page)).toHaveText("Holzwerkstatt");
  await expect(button(page, "Angaben bearbeiten")).toBeVisible();
});

test("a draft cannot be kept once it is being discarded", async ({ page }) => {
  const id = await openCase(page);
  const form = await discardForm(page);
  await form.getByLabel("Grund").fill("Pausiert");
  const slow = await hold(page, `**/api/akten/${id}/status`);
  await form.getByRole("button", { name: "Entwurf verwerfen" }).click();
  await slow.arrived;
  await expectNoWayBack(page);
  slow.release();
  await expect(page.getByText("Dieser Entwurf ist verworfen")).toBeVisible();
});

test("a new record waits for its save before it can be left", async ({ page }) => {
  await setUp(page);
  await page.goto("/treffer/neu");
  await page.getByLabel("Name der Förderung").fill("Waldwerkstatt");
  await page.getByLabel("Fördergeber", { exact: true }).fill("Beispielstiftung");
  await page.getByLabel("Art des Fördergebers").selectOption("Stiftung");
  await page.getByLabel("Quelle", { exact: true }).fill("https://example.invalid/programm");
  await page.getByLabel("Prüfdatum").fill("2026-12-31");
  await page.getByLabel("Warum passt die Förderung?").fill("Passt zur Werkstatt.");
  const slow = await hold(page, "**/api/treffer");
  await button(page, "Speichern").click();
  await slow.arrived;
  const cancel = page.getByRole("main").getByRole("link", { name: "Abbrechen", exact: true });
  await expect(cancel).toHaveAttribute("aria-disabled", "true");
  await cancel.click({ force: true });
  await expect(page).toHaveURL(/\/treffer\/neu$/);
  slow.release();
  await expect(heading(page)).toHaveText("Waldwerkstatt");
});

test("fields are locked when the page changes after saving", async ({ page }) => {
  await setUp(page);
  const id = await addRecord(page, "treffer", "Waldwerkstatt", {
    deadlineState: "bekannt",
    deadline: "2029-01-01",
  });
  await page.goto(`/treffer/${id}`);
  await button(page, "Verfolgen").click();
  const follow = await hold(page, `**/api/treffer/${id}/akten`);
  await button(page, "Verfolgen und Akte öffnen").click();
  await follow.arrived;
  await expect(page.getByLabel("Datum der Frist")).not.toBeEditable();
  await expectNoWayBack(page);
  follow.release();
  await expect(page).toHaveURL(/\/akten\//);

  await page.goto("/ideen");
  await button(page, "Neue Idee").click();
  const title = page.getByLabel("Titel der Idee");
  await title.fill("Sommerfreizeit");
  const idea = await hold(page, "**/api/ideen");
  await button(page, "Idee anlegen").click();
  await idea.arrived;
  await expect(title).not.toBeEditable();
  await expectNoWayBack(page);
  idea.release();
  await expect(heading(page)).toHaveText("Sommerfreizeit");

  await page.goto("/zugaenge");
  await button(page, "Zugang anlegen").first().click();
  const name = page.getByLabel("Name des Zugangs");
  await name.fill("Werkstattrechner");
  const access = await hold(page, "**/api/zugaenge");
  await page.locator("form button[type=submit]").click();
  await access.arrived;
  await expect(name).not.toBeEditable();
  await expectNoWayBack(page);
  access.release();
  await expect(page.getByText("Werkstattrechner").first()).toBeVisible();
});

test("linking an idea cannot be cancelled while it is saved", async ({ page }) => {
  await setUp(page);
  const id = await addRecord(page, "treffer", "Waldwerkstatt");
  const { idea } = await post(page, "/api/ideen", { title: "Sommerfreizeit" });
  await page.goto(`/treffer/${id}`);
  await button(page, "Idee verknüpfen").click();
  const form = page.getByRole("form", { name: "Idee verknüpfen" });
  await form.getByRole("combobox").selectOption(String(idea.id));
  const slow = await hold(page, `**/api/treffer/${id}/ideen/*`);
  await form.getByRole("button", { name: "Idee verknüpfen" }).click();
  await slow.arrived;
  await expectNoWayBack(page);
  slow.release();
  await expect(form).toHaveCount(0);
  const main = page.getByRole("main");
  await expect(main.getByRole("link", { name: "Sommerfreizeit" })).toBeVisible();
});

test("a failed follow unlocks the fields and keeps the focus", async ({ page }) => {
  await setUp(page);
  const id = await addRecord(page, "treffer", "Waldwerkstatt", {
    deadlineState: "bekannt",
    deadline: "2029-01-01",
  });
  await page.goto(`/treffer/${id}`);
  await button(page, "Verfolgen").click();
  await page.route(`**/api/treffer/${id}/akten`, (route) =>
    route.fulfill({ status: 500, json: { error: "internal" } }),
  );
  const date = page.getByLabel("Datum der Frist");
  await date.fill("2029-02-02");
  await date.press("Enter");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(date).toBeEditable();
  await expect(date).toHaveValue("2029-02-02");
  await expect(date).toBeFocused();
});

test("a conflict while discarding shows the new state and keeps the reason", async ({ page }) => {
  const id = await openCase(page);
  const form = await discardForm(page);
  await form.getByLabel("Grund").fill("Pausiert");
  const path = `/api/akten/${id}`;
  const { row } = await (await page.request.get(path)).json();
  const { giver, kind, sourceUrl, checkedAt, rationale, notes, version } = row;
  const { deadlineState, deadline, amountState, amountFromCents, amountToCents } = row;
  const renamed = await page.request.put(path, {
    headers,
    data: {
      ...{ name: "Holzwerkstatt", giver, kind, sourceUrl, checkedAt, rationale, notes, version },
      ...{ deadlineState, deadline, amountState, amountFromCents, amountToCents },
    },
  });
  expect(renamed.ok()).toBe(true);
  await form.getByRole("button", { name: "Entwurf verwerfen" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(heading(page)).toHaveText("Holzwerkstatt");
  await expect(form.getByLabel("Grund")).toHaveValue("Pausiert");
  // The second try knows the new state.
  await form.getByRole("button", { name: "Entwurf verwerfen" }).click();
  await expect(page.getByText("Dieser Entwurf ist verworfen")).toBeVisible();
});

test("discarding an approved draft says that the approval ends", async ({ page }) => {
  const id = await openCase(page);
  await openApplication(page, id);
  await chooseWay(page, "post");
  await waiveCosts(page);
  await addText(page, "Ziel", "Wald schützen");
  await approve(page);
  await page.goto(`/akten/${id}`);
  const form = await discardForm(page);
  await expect(form).toContainText("Eine Freigabe erlischt.");
  await expect(form).toContainText("Fristen und Aufgaben kannst du danach nur noch lesen");
});

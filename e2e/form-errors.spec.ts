import { expect, type Page, test } from "@playwright/test";
import { createCase, openApplication, openPart, section, setUp } from "./application-steps.ts";
import { answer } from "./ask.ts";
import { importExpenses, receipt } from "./payment-steps.ts";
import { lead, post } from "./search-steps.ts";

const phone = { width: 390, height: 844 };
const address = (number: number) => `https://example.invalid/quelle-${number}`;

/** More sources than fit on the screen, so a message in the wrong place is out of sight */
const openSources = async (page: Page) => {
  await setUp(page);
  for (let number = 10; number < 22; number++)
    await post(page, "/api/suche/quellen", {
      url: address(number),
      giverId: null,
      rhythm: "monatlich",
      nextCheckOn: null,
    });
  await page.goto("/suche");
  const sources = section(page, "Quellen");
  const edit = sources.getByRole("button", { name: /^Ändern: / });
  await expect(edit).toHaveCount(12);
  return { sources, edit, form: sources.getByRole("form", { name: "Quelle bearbeiten" }) };
};

for (const [device, size] of [
  ["Handy", phone],
  ["PC", { width: 1280, height: 900 }],
] as const)
  test(`Eine doppelte Adresse der letzten Quelle steht am Feld und im Blick (${device})`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    const { edit, form } = await openSources(page);
    await edit.last().click();
    const url = form.getByLabel("Adresse der Quelle");
    const own = await url.inputValue();
    await url.fill(own === address(10) ? address(11) : address(10));
    await form.getByRole("button", { name: "Quelle speichern" }).click();
    const alert = page.getByRole("alert").filter({ hasText: "bereits als Quelle" });
    await expect(alert).toHaveCount(1);
    await expect(alert).toBeInViewport();
    await expect(url).toBeFocused();
    await expect(url).toHaveAttribute("aria-invalid", "true");
    await expect(url).toHaveAccessibleDescription(/bereits als Quelle/);

    // The message speaks about the address that was sent, not about the next one.
    await url.fill(own);
    await expect(alert).toHaveCount(0);
    await expect(url).not.toHaveAttribute("aria-invalid");
  });

test("Die Meldung einer Quelle bleibt nicht bei einer anderen stehen", async ({ page }) => {
  const { sources, edit, form } = await openSources(page);
  await edit.first().click();
  await page.route("**/api/suche/quellen/*", (route) => route.abort());
  await form.getByRole("button", { name: "Quelle speichern" }).click();
  const alert = sources.getByRole("alert");
  await expect(alert).toHaveCount(1);
  await expect(alert).toBeInViewport();
  await form.getByRole("button", { name: "Abbrechen" }).click();
  await expect(edit.first()).toBeFocused();
  await expect(alert).toHaveCount(0);

  const remove = sources.getByRole("button", { name: /^Löschen: / }).last();
  await remove.click();
  await answer(page, true);
  await expect(alert).toHaveCount(1);
  await expect(alert).toBeInViewport();
  await expect(remove).toBeFocused();
  await edit.first().click();
  await expect(form).toBeVisible();
  await expect(alert).toHaveCount(0);
});

test("Ein falscher Betrag einer Idee steht am Feld und bekommt den Fokus", async ({ page }) => {
  await page.setViewportSize(phone);
  await setUp(page);
  const { idea } = await post(page, "/api/ideen", { title: "Testidee" });
  await page.goto(`/ideen/${idea.id}`);
  await page.getByRole("button", { name: "Angaben ändern" }).click();
  const cost = page.getByLabel("Gesamtkosten in Euro");
  const need = page.getByLabel("Förderbedarf in Euro");
  const save = page.getByRole("button", { name: "Idee speichern" });
  await cost.fill("100,00");
  await need.fill("zehn");
  await save.click();
  const alert = page.getByRole("alert").filter({ hasText: "1.234,56" });
  await expect(alert).toHaveCount(1);
  await expect(alert).toBeInViewport();
  await expect(need).toBeFocused();
  await expect(need).toHaveAttribute("aria-invalid", "true");
  await expect(need).toHaveAccessibleDescription(/1\.234,56/);
  await expect(cost).not.toHaveAttribute("aria-invalid");

  await need.fill("50,00");
  await expect(alert).toHaveCount(0);
  await save.click();
  await expect(page.getByRole("button", { name: "Angaben ändern" })).toBeFocused();
});

test("Ein Fehler beim Sperren steht beim Zugang und bekommt den Fokus", async ({ page }) => {
  await page.setViewportSize(phone);
  await setUp(page);
  for (let number = 0; number < 10; number++)
    await post(page, "/api/zugaenge", { name: `Zugang ${number}`, right: "suche" });
  await page.goto("/zugaenge");
  await page.route("**/api/zugaenge/*", (route) => route.abort());
  const revoke = page.getByRole("button", { name: /^Sperren: / });
  await revoke.last().click();
  await answer(page, true);
  const alert = page.getByRole("alert").filter({ hasText: /./ });
  await expect(alert).toHaveCount(1);
  await expect(alert).toBeInViewport();
  await expect(alert).toBeFocused();

  await page.getByRole("button", { name: "Zugang anlegen" }).click();
  await expect(page.getByLabel("Name des Zugangs")).toBeFocused();
  await expect(alert).toHaveCount(0);
});

test("„Trotzdem anlegen“ bleibt nach einem Netzfehler stehen", async ({ page }) => {
  await setUp(page);
  await createCase(page, "Doppelakte");
  await page.goto("/akten/neu");
  await page.locator("input[name=name]").fill("Doppelakte");
  await page.locator("[name=giver]").fill("Beispielstiftung");
  await page.locator("[name=kind]").selectOption("Stiftung");
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  const confirm = page.getByRole("button", { name: "Trotzdem anlegen" });
  await expect(confirm).toBeVisible();
  await page.route("**/api/akten", (route) => route.abort());
  await confirm.press("Enter");
  const alert = page.getByRole("alert").filter({ hasText: "nicht geklappt" });
  await expect(alert).toBeInViewport();
  await expect(confirm).toBeFocused();

  // With another name nobody confirmed, so the button goes and the message takes the focus.
  await page.locator("input[name=name]").fill("Andere Akte");
  await confirm.press("Enter");
  await expect(confirm).toHaveCount(0);
  await expect(alert).toBeFocused();

  await page.unroute("**/api/akten");
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Andere Akte" })).toBeVisible();
});

test("Anmelden mit Passkey behält bei einem Fehler den Fokus", async ({ page }) => {
  await setUp(page);
  await page.context().clearCookies();
  await page.goto("/anmelden");
  await page.route("**/api/auth/passkey/**", async (route) => {
    await new Promise((done) => setTimeout(done, 300));
    await route.fulfill({ status: 500, json: {} });
  });
  const passkey = page.getByRole("button", { name: "Mit Passkey anmelden" });
  await passkey.press("Enter");
  await expect(passkey).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByText("Meldet an …")).toBeVisible();
  await expect(page.getByText("Speichert …")).toHaveCount(0);
  await expect(page.getByRole("alert").filter({ hasText: /./ })).toBeVisible();
  await expect(passkey).toBeFocused();
});

test("Ein abgelehnter Beleg nennt nur die erlaubten Formate", async ({ page }) => {
  const { receipts, expenses } = await importExpenses(page, "Testladen");
  const damaged = { ...receipt("kaputt.pdf"), buffer: Buffer.from("kein PDF") };
  const check = async (area: typeof receipts) => {
    await expect(area.getByRole("alert")).toContainText("PDF, JPG oder PNG");
    await expect(area.getByRole("alert")).not.toContainText("DOCX");
  };
  await receipts.getByRole("button", { name: "Belege auswählen" }).click();
  await receipts.getByLabel("Belegdateien auswählen").setInputFiles([damaged]);
  await receipts.getByRole("button", { name: "Belege hochladen" }).click();
  await check(receipts);

  await expenses.getByRole("button", { name: /^Details zu / }).click();
  await expenses.getByRole("button", { name: "Beleg hinzufügen" }).click();
  await expenses.getByLabel("Beleg zu dieser Ausgabe hochladen").setInputFiles([damaged]);
  await expenses.getByRole("button", { name: "Beleg speichern" }).click();
  await check(expenses);
});

test("Eine gespeicherte Quelle meldet das in der Liste und nimmt niemandem den Fokus", async ({
  page,
}) => {
  await setUp(page);
  await lead(page, "Ahornfonds", address(1));
  await page.goto("/suche");
  const sources = section(page, "Quellen");
  await sources.getByRole("button", { name: `Ändern: ${address(1)}` }).click();
  await sources.getByLabel("Rhythmus").selectOption("vierteljaehrlich");
  await page.route("**/api/suche/quellen/*", async (route) => {
    await new Promise((done) => setTimeout(done, 500));
    await route.continue();
  });
  await sources.getByRole("button", { name: "Quelle speichern" }).click();
  const elsewhere = page.getByRole("button", { name: "Suche pausieren" });
  await elsewhere.focus();
  await expect(sources.getByRole("status")).toHaveText("Gespeichert.");
  await expect(sources.getByRole("form")).toHaveCount(0);
  await expect(elsewhere).toBeFocused();
});

test("Ein falscher Betrag im Kostenplan meldet sich am Feld", async ({ page }) => {
  await setUp(page);
  await openApplication(page, await createCase(page, "Sommerwerkstatt"));
  await openPart(page, "Kosten und Finanzierung");
  const add = page.getByRole("button", { name: "Position hinzufügen", exact: true });
  await add.click();
  await page.getByLabel("Bezeichnung").fill("Material");
  const amount = page.getByLabel("Betrag (Euro)");
  await amount.fill("1,2,3");
  await add.click();
  await expect(section(page, "Kosten und Finanzierung").getByRole("alert")).toBeVisible();
  await expect(amount).toHaveAccessibleDescription(/Prüfe den Betrag/);
  await expect(amount).toBeFocused();
  await amount.fill("12,30");
  await expect(amount).toHaveAccessibleDescription("");
});

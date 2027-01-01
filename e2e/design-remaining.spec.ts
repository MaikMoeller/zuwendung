import { expect, test } from "@playwright/test";
import { headers, setUp } from "./application-steps.ts";
import { answer } from "./ask.ts";
import { lead, post, source } from "./search-steps.ts";

for (const group of ["treffer", "akten"] as const) {
  test(`Neue ${group} schützen Eingaben und öffnen nach dem Speichern den Eintrag`, async ({
    page,
  }) => {
    await setUp(page);
    await page.goto(`/${group}/neu`);
    const name = page.locator("input[name=name]");
    await name.fill("Testwerkstatt");
    const cancel = page.getByRole("main").getByRole("link", { name: "Abbrechen" });
    await cancel.click();
    await answer(page, false, "noch nicht gespeichert");
    await expect(name).toHaveValue("Testwerkstatt");
    await expect(cancel).toBeFocused();
    await cancel.click();
    await answer(page, true, "noch nicht gespeichert");
    await expect(page).toHaveURL(new RegExp(`/${group}$`));
    await page.goto(`/${group}/neu`);
    await name.fill("Testwerkstatt");
    await page.locator("[name=giver]").fill("Teststiftung");
    await page.locator("[name=kind]").selectOption("Stiftung");
    if (group === "treffer") {
      await page.locator("[name=sourceUrl]").fill(source);
      await page.locator("[name=checkedAt]").fill("2026-01-01");
      await page.locator("[name=rationale]").fill("Passt zur Werkstatt.");
    }
    await page.locator("[name=amountState]").selectOption("bekannt");
    const from = page.locator("[name=amountFrom]");
    await from.fill("falsch");
    const save = page.getByRole("button", { name: "Speichern", exact: true });
    await save.click();
    await expect(from).toBeFocused();
    await expect(from).toHaveValue("falsch");
    await expect(from).toHaveAttribute("aria-invalid", "true");
    await expect(from).toHaveAccessibleDescription(/Prüfe die Beträge/);
    await from.fill("100,00");
    const to = page.locator("[name=amountTo]");
    await to.fill("99,99");
    await save.click();
    await expect(to).toBeFocused();
    await expect(to).toHaveAttribute("aria-invalid", "true");
    await expect(from).not.toHaveAttribute("aria-invalid", "true");
    await expect(to).toHaveValue("99,99");
    await to.fill("120,00");
    await save.click();
    await expect(page).toHaveURL(
      (url) => new RegExp(`^/${group}/[^/]+$`).test(url.pathname) && !url.pathname.endsWith("/neu"),
    );
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Testwerkstatt", level: 1 })).toBeVisible();
  });
}

test("Passkey entfernen fragt nach und lässt den Passkey bei Abbruch bestehen", async ({
  page,
}) => {
  await setUp(page);
  let deletes = 0;
  await page.route("**/api/auth/passkey/list-user-passkeys", (route) =>
    route.fulfill({ json: deletes ? [] : [{ id: "test-key", name: "Testgerät" }] }),
  );
  await page.route("**/api/auth/passkey/delete-passkey", (route) => {
    deletes++;
    return route.fulfill({ json: { status: true } });
  });
  await page.goto("/personen");
  const remove = page.getByRole("button", { name: "Passkey entfernen" });
  await remove.click();
  await answer(page, false, "Testgerät", "nicht mehr anmelden");
  expect(deletes).toBe(0);
  await expect(remove).toBeFocused();
  await expect(page.getByText("Testgerät")).toBeVisible();
  await remove.click();
  await answer(page, true, "Testgerät", "nicht mehr anmelden");
  await expect(page.getByText("Passkey entfernt.")).toBeVisible();
  await expect(page.getByText("Testgerät")).toHaveCount(0);
  expect(deletes).toBe(1);
});

test("Auf der Ideenseite kann die Rückfrage das Entknüpfen abbrechen", async ({ page }) => {
  await setUp(page);
  const { idea } = await post(page, "/api/ideen", { title: "Testidee" });
  const program = await lead(page, "Testprogramm", source);
  const response = await page.request.put(`/api/treffer/${program}/ideen/${idea.id}`, { headers });
  expect(response.ok()).toBe(true);
  await page.goto(`/ideen/${idea.id}`);
  const remove = page.getByRole("button", { name: "Verknüpfung mit „Testprogramm“ lösen" });
  await remove.click();
  await answer(page, false, "Testprogramm", "nicht mehr mit dieser Idee verknüpft");
  await expect(remove).toBeFocused();
  await expect(page.getByRole("link", { name: "Testprogramm" })).toBeVisible();
  await remove.click();
  await answer(page, true, "Testprogramm", "nicht mehr mit dieser Idee verknüpft");
  await expect(remove).toHaveCount(0);
  await page.getByRole("button", { name: "Programm verknüpfen" }).click();
  await page.getByLabel("Programm zum Verknüpfen").selectOption({ label: "Testprogramm" });
  await page.getByRole("button", { name: "Programm verknüpfen" }).click();
  await expect(remove).toBeVisible();
  await expect(page.getByRole("heading", { name: "Passende Programme" })).toBeFocused();
});

test("Listenseiten öffnen ohne Eingabeformulare", async ({ page }) => {
  await setUp(page);
  for (const path of [
    "/ideen",
    "/foerdergeber",
    "/suche",
    "/zahlungen",
    "/vereinsunterlagen",
    "/personen",
    "/zugaenge",
  ]) {
    await page.goto(path);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(main.locator("form:visible"), path).toHaveCount(0);
  }
});

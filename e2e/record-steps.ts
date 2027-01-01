import { expect, type Locator, type Page } from "@playwright/test";
import { answer } from "./ask.ts";

/** Opens one part of the page of a programme or a case. Its name may be followed by a number. */
export const openPart = async (page: Page, name: string) => {
  const link = page
    .getByRole("navigation", { name: "Bereiche" })
    .getByRole("link", { name: new RegExp(`^${name}( \\d+)?$`) });
  await link.click();
  await expect(link).toHaveAttribute("aria-current", "page");
};

/** Opens a form behind the button that carries its name. */
export const openForm = async (scope: Locator, name: string) => {
  await scope.getByRole("button", { name, exact: true }).click();
  const form = scope.getByRole("form", { name, exact: true });
  await expect(form).toBeVisible();
  return form;
};

export const chooseRare = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Weitere Aktionen" }).click();
  await page.getByRole("button", { name, exact: true }).click();
};

/** What to do next, the card above the parts */
export const nextStep = (page: Page) =>
  page.locator("section", { has: page.locator("#next-step") });

export const reject = async (page: Page, reason: string) => {
  await nextStep(page).getByRole("button", { name: "Ablehnen", exact: true }).click();
  const form = page.getByRole("form", { name: "Treffer ablehnen" });
  await form.getByRole("textbox", { name: "Grund" }).fill(reason);
  await form.getByRole("button", { name: "Treffer ablehnen" }).click();
  await expect(form).toHaveCount(0);
};

export const discardForm = async (page: Page) => {
  await chooseRare(page, "Entwurf verwerfen");
  return page.getByRole("form", { name: "Entwurf verwerfen" });
};

export const discardDraft = async (page: Page, reason: string) => {
  const form = await discardForm(page);
  await form.getByRole("textbox", { name: "Grund" }).fill(reason);
  await form.getByRole("button", { name: "Entwurf verwerfen" }).click();
  await expect(form).toHaveCount(0);
};

export const closeCase = async (page: Page, ...texts: string[]) => {
  await nextStep(page).waitFor();
  const button = nextStep(page).getByRole("button", { name: "Abschließen", exact: true });
  if (await button.isVisible()) await button.click();
  else await chooseRare(page, "Abschließen");
  await answer(page, true, ...texts);
};

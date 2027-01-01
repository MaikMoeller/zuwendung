import { expect, type Page } from "@playwright/test";

/** Answers the question the app asks and checks that it names what will happen. */
export const answer = async (page: Page, yes: boolean, ...texts: string[]) => {
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  for (const text of texts) await expect(dialog).toContainText(text);
  const buttons = dialog.getByRole("button");
  await (yes ? buttons.last() : buttons.nth(1)).click();
  await expect(dialog).toBeHidden();
};

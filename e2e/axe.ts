import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export const axe = async (page: Page) => {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const before = page.viewportSize();
  for (const [width, height] of [
    [1280, 900],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      expect(
        (await new AxeBuilder({ page }).analyze()).violations,
        `${page.url()} ${width} ${colorScheme}`,
      ).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
    }
  }
  // The navigation differs per width, so the steps after this go on where they were.
  if (before) await page.setViewportSize(before);
};

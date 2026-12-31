import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export const axe = async (page: Page) => {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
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
};

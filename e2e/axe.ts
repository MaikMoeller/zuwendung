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
        (
          await new AxeBuilder({ page })
            // Not on by default: who speaks to the screen says what a button shows.
            .options({ rules: { "label-content-name-mismatch": { enabled: true } } })
            .analyze()
        ).violations,
        `${page.url()} ${width} ${colorScheme}`,
      ).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
    }
  }
  await page.setViewportSize({ width: 360, height: 740 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
    `${page.url()} 360`,
  ).toBeLessThanOrEqual(360);
  // The navigation differs per width, so the steps after this go on where they were.
  if (before) await page.setViewportSize(before);
};

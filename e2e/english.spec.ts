import { expect, test } from "@playwright/test";
import { axe } from "./axe.ts";
import { fillWithLongNames, tooSmall } from "./design-steps.ts";

// Translated labels have other widths and other words than the German ones.
test("Die englische Oberfläche hält Namen, Größen und Breiten ein", async ({ page, context }) => {
  const records = await fillWithLongNames(page);
  const english = await context.browser()?.newContext({
    locale: "en",
    storageState: await context.storageState(),
  });
  if (!english) throw new Error("Missing browser");
  try {
    const translated = await english.newPage();
    for (const path of ["/", "/treffer", "/akten", "/fristen", "/verein", ...records]) {
      await translated.goto(path);
      await axe(translated);
      await translated.setViewportSize({ width: 360, height: 740 });
      await translated.waitForLoadState("networkidle");
      for (const tabs of await translated.getByRole("navigation").all())
        expect.soft(await tooSmall(tabs), path).toEqual([]);
      await translated.setViewportSize({ width: 1280, height: 900 });
    }
  } finally {
    await english.close();
  }
});

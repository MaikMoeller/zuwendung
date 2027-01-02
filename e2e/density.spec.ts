import { expect, test } from "@playwright/test";
import { setUp } from "./application-steps.ts";
import { addEntry, addRecord, tooSmall } from "./design-steps.ts";

const desk = { width: 1280, height: 900 };

test("Mit der Maus sind Bedienelemente kompakt, mit dem Finger groß genug", async ({
  browser,
  page,
}) => {
  await setUp(page);
  await page.setViewportSize(desk);
  const id = await addRecord(page, "akten", "Sommerwerkstatt");
  await addEntry(page, id, "Fotos sammeln", null);
  await page.goto("/akten");
  const create = { name: "Akte anlegen" };
  await expect(page.getByRole("link", create)).toHaveCSS("height", "36px");

  const tablet = await browser.newContext({
    storageState: await page.context().storageState(),
    viewport: desk,
    hasTouch: true,
    isMobile: true,
  });
  const touched = await tablet.newPage();
  await touched.goto(page.url());
  await expect(touched.getByRole("link", create)).toHaveCSS("height", "44px");
  for (const path of ["/", "/akten", `/akten/${id}`, "/verein", "/suche", "/fristen"]) {
    await touched.goto(path);
    await expect(touched.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(touched.getByText("Wird geladen …")).toHaveCount(0);
    expect(await tooSmall(touched.locator("body")), path).toEqual([]);
  }
  await tablet.close();
});

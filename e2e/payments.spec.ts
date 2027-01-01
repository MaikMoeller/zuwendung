import { expect, test } from "@playwright/test";
import { section, setUp } from "./application-steps.ts";
import { answer } from "./ask.ts";
import { axe } from "./axe.ts";

test("Import und Begründung öffnen erst bei Bedarf und melden das Speichern", async ({ page }) => {
  await setUp(page);
  await page.goto("/zahlungen");
  const open = page.getByRole("button", { name: "Import öffnen" });
  const csv = page.getByLabel("Buchungsliste (CSV)");
  await expect(csv).toHaveCount(0);
  await open.press("Enter");
  await expect(csv).toBeFocused();
  await csv.setInputFiles({
    name: "Buchungen 2026.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Nr;Datum;Name;Zweck;Betrag;Konto;Status;Hinweis;Kontostand\r\n" +
        "1;2026-03-01;Testladen;Material;-10,00;TEST;ok;;0,00",
    ),
  });
  await page.getByRole("button", { name: "Vorschau anzeigen" }).click();
  const run = page.getByRole("button", { name: "Import übernehmen" });
  await expect(run).toBeVisible();
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await answer(page, false, "keine Buchungen aus dieser Vorschau");
  await expect(run).toBeVisible();
  await run.click();
  await expect(page.locator("#import-ergebnis")).toBeFocused();
  await expect(page.locator("#import-ergebnis")).toContainText("1");
  await expect(open).toBeVisible();

  const expenses = section(page, "Ausgaben");
  await expenses.getByRole("button", { name: /^Details zu / }).click();
  const edit = expenses.getByRole("button", { name: "Begründung ändern" });
  await edit.click();
  const reason = expenses.getByLabel("Warum es keinen Beleg gibt");
  await expect(reason).toBeFocused();
  await reason.fill("Testbegründung");
  await expenses.getByRole("button", { name: "Begründung speichern" }).click();
  await expect(expenses.getByText("Testbegründung", { exact: true })).toBeVisible();
  await expect(edit).toBeFocused();
  await expect(reason).toHaveCount(0);
  await axe(page);
});

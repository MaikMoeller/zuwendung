import { expect, type Locator, type Page } from "@playwright/test";
import { pdf as sample, section, setUp } from "./application-steps.ts";

const header = "Nr;Datum;Name;Zweck;Betrag;Konto;Status;Hinweis;Kontostand";

/** A list of bookings with one made up expense per shop */
export const bookings = (...shops: string[]) => ({
  name: "Buchungen 2026.csv",
  mimeType: "text/csv",
  buffer: Buffer.from(
    [
      header,
      ...shops.map((shop, row) => `${row + 1};2026-03-01;${shop};Material;-10,00;TEST;ok;;0,00`),
    ].join("\r\n"),
  ),
});

export const receipt = (name: string) => ({
  name,
  mimeType: "application/pdf",
  buffer: sample(name),
});

export const openImport = async (page: Page) => {
  await page.goto("/zahlungen");
  await page.getByRole("button", { name: "Import öffnen" }).click();
  return page.getByLabel("Buchungsliste (CSV)");
};

/** Sets up a club whose expenses come from a list of bookings. */
export const importExpenses = async (page: Page, ...shops: string[]) => {
  await setUp(page);
  await (await openImport(page)).setInputFiles(bookings(...shops));
  await page.getByRole("button", { name: "Vorschau anzeigen" }).click();
  await page.getByRole("button", { name: "Import übernehmen" }).click();
  await expect(page.locator("#import-ergebnis")).toBeFocused();
  return { receipts: section(page, "Belege"), expenses: section(page, "Ausgaben") };
};

/** Chooses a receipt that belongs to no booking yet and uploads it. */
export const uploadReceipt = async (receipts: Locator, name: string) => {
  await receipts.getByRole("button", { name: "Belege auswählen" }).click();
  await receipts.getByLabel("Belegdateien auswählen").setInputFiles([receipt(name)]);
  await receipts.getByRole("button", { name: "Belege hochladen" }).click();
};

/** Holds back matching requests until the returned function lets them go. */
export const hold = async (page: Page, url: string) => {
  const gate = Promise.withResolvers<void>();
  const arrived = Promise.withResolvers<void>();
  await page.route(url, async (route) => {
    arrived.resolve();
    await gate.promise;
    await route.continue();
  });
  return { arrived: arrived.promise, release: gate.resolve };
};

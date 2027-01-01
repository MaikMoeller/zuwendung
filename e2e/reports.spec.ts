import { expect, type Page, test } from "@playwright/test";
import {
  addText,
  approve,
  chooseWay,
  headers,
  openPoints,
  pdf,
  press,
  section,
  setUp,
} from "./application-steps.ts";
import { axe } from "./axe.ts";

const caseName = "Sommerwerkstatt";
const duty = "Nachweis Werkstatt";

const bookings = [
  "Nr;Datum;Name;Zweck;Betrag;Konto;Status;Hinweis;Kontostand",
  "1;2026-03-01;Testladen;Material;-120,00;TEST;ok;;0,00",
  "2;2026-02-01;Beispielstiftung;Foerderung;500,00;TEST;ok;;0,00",
].join("\r\n");

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const file = (name: string, note: string) => ({
  name,
  mimeType: "application/pdf",
  buffer: pdf(note),
});

const approvedCase = async (page: Page) => {
  const response = await page.request.post("/api/akten", {
    headers,
    data: {
      name: caseName,
      giver: "Beispielstiftung",
      kind: "Stiftung",
      sourceUrl: null,
      checkedAt: null,
      deadlineState: "unklar",
      deadline: null,
      amountState: "unklar",
      amountFromCents: null,
      amountToCents: null,
      rationale: null,
      notes: "",
      status: "eingereicht",
    },
  });
  expect(response.status()).toBe(201);
  const id = String((await response.json()).row.id);
  await page.goto(`/akten/${id}`);
  await button(page, "Als bewilligt markieren").click();
  await expect(section(page, "Pflichten")).toBeVisible();
  return id;
};

const importBookings = async (page: Page) => {
  await page.getByRole("navigation").getByRole("link", { name: "Zahlungen und Belege" }).click();
  const area = section(page, "Buchungen importieren");
  await area.getByRole("button", { name: "Import öffnen" }).click();
  const list = area.getByLabel("Buchungsliste (CSV)");
  const preview = button(page, "Vorschau anzeigen");
  await list.setInputFiles({
    name: "Buchungen 2026.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(bookings.replace("-120,00", "abc")),
  });
  await preview.click();
  await expect(area.getByRole("alert")).toContainText("Zeile 2, Spalte 5");
  await list.setInputFiles({
    name: "Buchungen 2026.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(bookings),
  });
  await preview.click();
  await expect(area.getByText("Neu 2, geändert 0", { exact: false })).toBeVisible();
  await area.getByLabel("Art der Einnahme 2").selectOption({ label: "Förderzahlung" });
  await area.getByLabel("Akte für Buchung 2").selectOption({ label: caseName });
  await axe(page);
  await button(page, "Import übernehmen").click();
  await expect(area.getByText("Übernommene Buchungen: 2.", { exact: false })).toBeVisible();
};

const addReceipts = async (page: Page) => {
  const list = section(page, "Ausgaben");
  await list.getByRole("button", { name: /^Details zu/ }).click();
  await list.getByRole("button", { name: "Beleg hinzufügen" }).click();
  await list.getByLabel("Beleg zu dieser Ausgabe hochladen").setInputFiles(file("a.pdf", "eins"));
  await list.getByRole("button", { name: "Beleg speichern" }).click();
  await expect(list.getByRole("link", { name: "a.pdf" })).toBeVisible();

  const upload = section(page, "Belege");
  await upload.getByRole("button", { name: "Belege auswählen" }).click();
  await upload.getByLabel("Belegdateien auswählen").setInputFiles(file("b.pdf", "zwei"));
  await upload.getByRole("button", { name: "Belege hochladen" }).click();
  const unknown = upload.getByLabel("Ausgabe für b.pdf");
  await unknown.selectOption({ index: 1 });
  await upload.getByRole("button", { name: "Verknüpfen und speichern" }).click();
  await expect(unknown).toHaveCount(0);
  await expect(list.getByRole("link", { name: "b.pdf" })).toBeVisible();
  await axe(page);
};

const addDuty = async (page: Page) => {
  const duties = section(page, "Pflichten");
  const form = duties.getByRole("form", { name: "Neue Pflicht" });
  await form.getByLabel("Titel").fill(duty);
  await form.getByLabel(/^Datum/).fill("2099-03-01");
  await press(form.getByRole("button", { name: "Pflicht anlegen" }));
  await expect(duties.getByRole("heading", { level: 3, name: duty })).toBeVisible();
  const deadlines = section(page, "Fristen und Aufgaben");
  await expect(deadlines.getByRole("link", { name: `Zur Pflicht ${duty}` })).toBeVisible();
  await expect(button(page, `${duty} erledigen`)).toHaveCount(0);
};

const allocate = async (page: Page) => {
  const plan = section(page, "Kostenplan mit Plan und Ist");
  await button(page, "Position hinzufügen").click();
  await plan.getByLabel("Bezeichnung").fill("Material");
  await plan.getByLabel("Betrag (Euro)").fill("120,00");
  await button(page, "Kostenplan speichern").click();
  await expect(plan.getByText("Plan 120,00", { exact: false })).toBeVisible();

  const area = section(page, "Zuordnungen");
  const form = area.getByRole("form", { name: "Neue Zuordnung" });
  await form.getByRole("combobox", { name: "Ausgabe", exact: true }).selectOption({ index: 1 });
  await form.getByLabel("Position im Kostenplan").selectOption({ label: "Material" });
  await form.getByLabel("Betrag für das Projekt (Euro)").fill("120,00");
  await form.getByLabel("Davon gefördert (Euro)").fill("120,00");
  await form.getByRole("button", { name: "Als Vorschlag anlegen" }).click();
  await expect(area.getByText("Vorschlag, noch nicht bestätigt")).toBeVisible();
  await axe(page);
  await area.getByRole("button", { name: /bestätigen$/ }).click();
  await expect(area.getByText("Bestätigt", { exact: true })).toBeVisible();
  await expect(plan.getByText("Ist 120,00", { exact: false })).toBeVisible();
};

const approveReport = async (page: Page) => {
  await page.getByRole("link", { name: `Bericht zu ${duty}` }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Bericht", exact: true })).toBeVisible();
  await expect(page.getByText(`${duty} · ${caseName}`)).toBeVisible();
  await expect(
    page
      .getByRole("navigation", { name: "Abschnitte" })
      .getByRole("link", { name: /^Berichtszeitraum/ }),
  ).toContainText("Unklar");
  await chooseWay(page, "post");
  await addText(page, "Verlauf", "Alles hat stattgefunden.", "Texte des Berichts");
  await expect(openPoints(page)).toContainText("Es gibt keine offenen Punkte.");
  await expect(openPoints(page).getByRole("link")).toHaveCount(0);
  await approve(page);
  await axe(page);
};

test("Import, Beleg, Pflicht, Zuordnung und Bericht bis zur Freigabe", async ({ page }) => {
  await setUp(page);
  const id = await approvedCase(page);
  await importBookings(page);
  await addReceipts(page);
  await page.goto(`/akten/${id}`);
  await addDuty(page);
  await allocate(page);
  await approveReport(page);

  await page.goto(`/akten/${id}`);
  await expect(section(page, "Verlauf").getByText("Bericht freigegeben")).toBeVisible();
  await expect(section(page, "Verlauf").getByText("Zuordnung bestätigt")).toBeVisible();
  await axe(page);
  await button(page, "Abschließen").click();
  await expect(page.getByText(`Diese Pflichten sind noch offen: ${duty}`)).toBeVisible();
  await axe(page);
});

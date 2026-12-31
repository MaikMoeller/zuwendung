import { expect, type Page, test } from "@playwright/test";
import { headers, section, setUp } from "./application-steps.ts";
import { axe } from "./axe.ts";

const funder = "Beispielstiftung Ahorn";
const program = "Ahornfonds";
const source = "https://example.invalid/ahorn";
const earlierSource = "https://example.invalid/wurzel";
const passage = 'Abschnitt 4 <angebot data-test="text">';
const condition = { kind: "verein", text: "Der Verein hat eine Werkstatt.", source: "Abschnitt 5" };

const post = async (page: Page, path: string, data: object, status = 201) => {
  const response = await page.request.post(path, { headers, data });
  expect(response.status(), `${path} ${await response.text()}`).toBe(status);
  return response.json();
};

const lead = async (page: Page, name: string, url: string) => {
  const { row } = await post(page, "/api/treffer", {
    name,
    giver: funder,
    kind: "Stiftung",
    sourceUrl: url,
    checkedAt: "2020-01-01",
    deadlineState: "bekannt",
    deadline: "2099-01-31",
    amountState: "unklar",
    amountFromCents: null,
    amountToCents: null,
    rationale: "Passt zur Werkstatt.",
  });
  return String(row.id);
};

const searchAssistant = async (page: Page) => {
  const { token } = await post(page, "/api/zugaenge", { name: "Testsuche", right: "suche" });
  return async (name: string, args: object) => {
    const response = await page.request.post("/mcp", {
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-11-25",
      },
      data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
    });
    const answer = await response.json();
    expect(answer.error, name).toBeUndefined();
    expect(answer.result.isError, `${name} ${JSON.stringify(answer.result)}`).toBeFalsy();
    return answer.result.structuredContent;
  };
};

const seed = async (page: Page) => {
  const trefferId = await lead(page, program, source);
  const old = await lead(page, "Früherer Wurzelfonds", earlierSource);
  const { akteId } = await post(page, `/api/treffer/${trefferId}/akten`, {
    version: 1,
    ideaId: null,
    deadlineState: "bekannt",
    deadline: "2099-01-15",
  });
  await post(
    page,
    `/api/treffer/${old}/status`,
    {
      version: 1,
      status: "abgelehnt",
      reason: "Das Vorhaben passte damals nicht.",
    },
    200,
  );
  const call = await searchAssistant(page);
  const proof = { trefferId, passage, sourceUrl: source, checkedAt: "2020-01-02" };
  await call("aenderung_vorschlagen", {
    ...proof,
    change: {
      group: "frist",
      value: {
        deadlineState: "bekannt",
        deadline: "2099-03-31",
        deadlineRule: null,
        deadlineFrom: null,
        deadlineFixed: true,
      },
    },
  });
  const fundingType = {
    ...proof,
    change: { group: "foerderart", value: { fundingType: "Sachmittel" } },
  };
  await call("aenderung_vorschlagen", fundingType);
  await call("aenderung_vorschlagen", {
    ...proof,
    change: { group: "bedingung_neu", value: condition },
  });
  const order = await call("suchauftrag_lesen", {});
  const entry = order.sources.find((row: { url: string }) => row.url === source);
  await call("quellen_melden", {
    sources: [{ id: entry.id, result: "geaendert", hash: "a".repeat(64) }],
  });
  await call("suchlauf_melden", {
    parts: ["export_bund"],
    numbers: { newPrograms: 0, changes: 3, sources: 1, ratings: 0 },
    remark: "Richtlinie geprüft.",
  });
  const newProof = () =>
    call("aenderung_vorschlagen", { ...fundingType, passage: "Merkblatt, Seite 2" });
  return { caseId: String(akteId), trefferId, newProof };
};

test("Suchlauf prüfen und Änderungen entscheiden", async ({ page }) => {
  await setUp(page);
  const { caseId, trefferId, newProof } = await seed(page);
  const search = page.getByRole("navigation").getByRole("link", { name: "Suche", exact: true });
  await search.click();
  const changes = section(page, "Offene Änderungen");
  const sources = section(page, "Quellen");
  const sourceRow = sources
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: source, exact: true }) });
  await expect(section(page, "Letzte Suchläufe").getByText("Richtlinie geprüft.")).toBeVisible();
  await expect(section(page, "Förderdatenbank des Bundes").getByText(/CC BY-ND 4.0/)).toBeVisible();
  await expect(changes.getByText(passage, { exact: true })).toHaveCount(3);
  await expect(changes.locator("angebot")).toHaveCount(0);
  await expect(sourceRow.getByText("Geändert", { exact: true })).toBeVisible();
  await axe(page);

  await page.getByRole("button", { name: "Suche pausieren" }).click();
  await expect(page.getByText("Die Suche ist pausiert.")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Suche fortsetzen" }).click();
  await expect(page.getByRole("button", { name: "Suche pausieren" })).toBeVisible();

  await changes.getByRole("link", { name: program, exact: true }).first().click();
  await expect(page.getByRole("heading", { name: program, level: 1, exact: true })).toBeVisible();
  const deadlines = changes
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "Frist", exact: true }) });
  await expect(deadlines.getByText("31.01.2099", { exact: true })).toBeVisible();
  await expect(deadlines.getByText("31.03.2099", { exact: true })).toBeVisible();
  await expect(deadlines.getByRole("link", { name: program, exact: true })).toHaveAttribute(
    "href",
    `/akten/${caseId}`,
  );
  const experience = section(page, "Frühere Erfahrungen mit dem Fördergeber");
  await expect(experience.getByRole("link", { name: "Früherer Wurzelfonds" })).toBeVisible();
  await expect(experience.getByText("Grund: Das Vorhaben passte damals nicht.")).toBeVisible();
  await axe(page);
  await deadlines.getByRole("button", { name: "Annehmen" }).click();
  await expect(changes.getByText("Änderung angenommen.")).toBeVisible();
  expect(await (await page.request.get(`/api/treffer/${trefferId}`)).json()).toMatchObject({
    row: { deadline: "2099-03-31" },
  });
  const outdated = changes.getByRole("listitem").filter({
    has: page.getByRole("heading", { name: "Neue Bedingung", exact: true }),
  });
  await post(page, `/api/treffer/${trefferId}/bedingungen`, condition);
  await outdated.getByRole("button", { name: "Annehmen" }).click();
  await expect(changes.getByRole("alert")).toContainText("Der Vorschlag ist veraltet");
  await expect(outdated.getByRole("button", { name: "Annehmen" })).toBeDisabled();
  await outdated.getByRole("button", { name: "Verwerfen" }).click();
  await expect(outdated).toHaveCount(0);
  await changes
    .getByRole("textbox", { name: "Grund für das Verwerfen (freiwillig)" })
    .fill("Die Richtlinie gilt für einen anderen Fonds.");
  await newProof();
  await changes.getByRole("button", { name: "Verwerfen" }).click();
  await expect(changes.getByRole("alert")).toContainText("inzwischen geändert");
  await expect(changes.getByText("Merkblatt, Seite 2", { exact: true })).toBeVisible();
  await changes.getByRole("button", { name: "Verwerfen" }).click();
  await expect(changes.getByText("Es gibt keine offenen Änderungen.")).toBeVisible();
  const history = section(page, "Verlauf");
  await expect(history.getByText("Änderung verworfen", { exact: true })).toHaveCount(2);
  await expect(history.getByText("Die Richtlinie gilt für einen anderen Fonds.")).toBeVisible();
  expect(await (await page.request.get(`/api/akten/${caseId}`)).json()).toMatchObject({
    row: { deadline: "2099-01-15" },
  });
});

test("Suchquellen ändern, anlegen und löschen", async ({ page }) => {
  await setUp(page);
  await lead(page, program, source);
  await page.goto("/suche");
  const sources = section(page, "Quellen");
  await sources.getByRole("button", { name: `${source} ändern` }).click();
  await sources.getByLabel("Prüfrhythmus").selectOption("woechentlich");
  await axe(page);
  await sources.getByRole("button", { name: "Quelle speichern" }).click();
  await expect(sources.getByText("Wöchentlich", { exact: true })).toBeVisible();
  page.once("dialog", (dialog) => void dialog.accept());
  await sources.getByRole("button", { name: `${source} löschen` }).click();
  await expect(sources.getByRole("alert")).toContainText("Ein Programm nutzt diese Quelle.");
  await sources.getByRole("button", { name: "Quelle hinzufügen" }).click();
  const first = "https://example.invalid/erste-quelle";
  const other = "https://example.invalid/weitere-quelle";
  await sources.getByLabel("Adresse der Quelle").fill(first);
  await sources
    .getByRole("combobox", { name: "Fördergeber", exact: true })
    .selectOption({ label: funder });
  await sources.getByRole("button", { name: "Quelle speichern" }).click();
  await sources.getByRole("button", { name: `${first} ändern` }).click();
  await sources.getByLabel("Adresse der Quelle").fill(other);
  await sources.getByRole("button", { name: "Quelle speichern" }).click();
  await expect(sources.getByRole("link", { name: first })).toHaveCount(0);
  await expect(sources.getByRole("heading", { name: "Quellen", exact: true })).toBeFocused();
  const giver = sources
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: other }) })
    .getByRole("link", { name: funder });
  await giver.click();
  await expect(sources.getByText("Wöchentlich", { exact: true })).toBeVisible();
  page.once("dialog", (dialog) => void dialog.accept());
  await sources.getByRole("button", { name: `${other} löschen` }).click();
  await expect(sources.getByRole("link", { name: other })).toHaveCount(0);
  await expect(sources.getByText("Eintrag gelöscht.")).toBeVisible();
});

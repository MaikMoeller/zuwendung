import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import { headers, section, setUp } from "./application-steps.ts";
import { axe } from "./axe.ts";
import { webOrigin } from "./ports.ts";
import { openPart } from "./record-steps.ts";

/** An assistant with the right to write, it can only ever propose. */
const assistant = async (page: Page, request: APIRequestContext) => {
  const response = await page.request.post("/api/zugaenge", {
    headers,
    data: { name: "Testassistent", right: "schreiben" },
  });
  expect(response.status()).toBe(201);
  const { token } = await response.json();
  return async (name: string, args: object) => {
    const answer = await request.post(`${webOrigin}/mcp`, {
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-11-25",
      },
      data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
    });
    const { result } = await answer.json();
    expect(result?.isError, `${name} ${JSON.stringify(result)}`).toBeFalsy();
    return result.structuredContent;
  };
};

const createLead = async (page: Page) => {
  const response = await page.request.post("/api/treffer", {
    headers,
    data: {
      name: "Wiesenfonds",
      giver: "Beispielstiftung Wiese",
      kind: "Stiftung",
      sourceUrl: "https://example.invalid/wiese",
      checkedAt: "2026-12-01",
      deadlineState: "unklar",
      deadline: null,
      amountState: "unklar",
      amountFromCents: null,
      amountToCents: null,
      rationale: "Passt vielleicht zur Werkstatt.",
    },
  });
  expect(response.status()).toBe(201);
  return String((await response.json()).row.id);
};

const kept = "Der Verein ist gemeinnützig";
const changed = "Der Verein hat seinen Sitz im Land";

const propose = async (call: Awaited<ReturnType<typeof assistant>>, trefferId: string) => {
  for (const text of [kept, changed]) {
    const { condition } = await call("bedingung_vorschlagen", {
      trefferId,
      kind: "verein",
      text,
      source: "Richtlinie",
    });
    const { stamp } = await call("profil_lesen", {});
    await call("bewertung_vorschlagen", {
      trefferId,
      conditionId: condition.id,
      conditionVersion: condition.contentVersion,
      subjectStamp: stamp,
      ideaId: null,
      rating: "erfuellt",
      reason: "Steht in der Satzung.",
    });
  }
  await call("prioritaet_vorschlagen", { trefferId, priority: "hoch", reason: "Passt gut." });
  for (const title of ["Zwischenstand", "Verwendungsnachweis"])
    await call("programmpflicht_anlegen", {
      trefferId,
      kind: "zwischenbericht",
      title,
      timing: "Nach dem Ende",
      source: "Merkblatt",
      requirements: "",
      includeReceipts: false,
    });
};

const entry = (page: Page, region: string, heading: string) =>
  section(page, region)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: heading, exact: true }) });

const conditions = async (page: Page) => {
  const first = entry(page, "Passung", kept);
  await first.getByRole("button", { name: "Bedingung bestätigen" }).click();
  await expect(first.getByRole("button", { name: "Bedingung bestätigen" })).toBeHidden();
  await first.getByRole("button", { name: "Vorschlag bestätigen" }).click();
  await expect(first.getByRole("button", { name: "Vorschlag bestätigen" })).toBeHidden();

  const second = entry(page, "Passung", changed);
  await second.getByRole("button", { name: "Bedingung ändern" }).click();
  const edit = second.getByRole("form", { name: "Bedingung bearbeiten" });
  await edit.getByRole("textbox", { name: "Fundstelle" }).fill("Richtlinie Abschnitt 3");
  await edit.getByRole("button", { name: "Bedingung speichern" }).click();
  await expect(edit).toBeHidden();
  await expect(second).toContainText("Richtlinie Abschnitt 3");
  await second.getByRole("button", { name: "Vorschlag ändern" }).click();
  const rating = second.getByRole("form", { name: `Bewertung zu „${changed}“` });
  await expect(rating.getByRole("textbox", { name: "Begründung" })).toHaveValue(
    "Steht in der Satzung.",
  );
  await rating.getByRole("combobox", { name: "Bewertung" }).selectOption("unklar");
  await rating.getByRole("textbox", { name: "Begründung" }).fill("Sitz noch prüfen.");
  await rating.getByRole("button", { name: "Bewertung speichern" }).click();
  await expect(rating).toBeHidden();
  await expect(second).toContainText("Sitz noch prüfen.");
  await expect(second.getByRole("button", { name: "Vorschlag bestätigen" })).toBeHidden();
};

const priority = async (page: Page, call: Awaited<ReturnType<typeof assistant>>, id: string) => {
  const area = section(page, "Priorität");
  await area.getByRole("button", { name: "Priorität bestätigen" }).click();
  await expect(area.getByRole("button", { name: "Priorität bestätigen" })).toBeHidden();
  await call("prioritaet_vorschlagen", { trefferId: id, priority: "niedrig", reason: "Zu klein." });
  await page.reload();
  await area.getByRole("button", { name: "Priorität ändern" }).click();
  await expect(area.getByRole("textbox", { name: "Begründung" })).toHaveValue("Zu klein.");
  await area.getByRole("combobox", { name: "Priorität" }).selectOption("mittel");
  await area.getByRole("button", { name: "Priorität speichern" }).click();
  await expect(area.getByText("Gespeichert.")).toBeVisible();
  await expect(area.getByRole("button", { name: "Priorität bestätigen" })).toBeHidden();
};

const duties = async (page: Page) => {
  await openPart(page, "Unterlagen");
  const area = section(page, "Erwartete Pflichten");
  await area.getByRole("button", { name: "Pflicht „Zwischenstand“ bestätigen" }).click();
  await expect(
    area.getByRole("button", { name: "Pflicht „Zwischenstand“ bestätigen" }),
  ).toBeHidden();
  await area.getByRole("button", { name: "Verwendungsnachweis ändern" }).click();
  const edit = area.getByRole("form", { name: "Pflicht bearbeiten" });
  await edit.getByRole("textbox", { name: "Zeitpunkt" }).fill("Drei Monate nach Ende");
  await edit.getByRole("button", { name: "Pflicht speichern" }).click();
  await expect(edit).toBeHidden();
  await expect(area).toContainText("Drei Monate nach Ende");
  const confirm = area.getByRole("button", { name: "Pflicht „Verwendungsnachweis“ bestätigen" });
  await confirm.click();
  await expect(confirm).toBeHidden();
};

test("Vorschläge eines Assistenten bestätigen und ändern", async ({ page, request }) => {
  await setUp(page);
  const id = await createLead(page);
  const call = await assistant(page, request);
  await propose(call, id);
  await page.goto(`/treffer/${id}`);
  await axe(page);
  await conditions(page);
  await priority(page, call, id);
  await duties(page);
  await axe(page);
});

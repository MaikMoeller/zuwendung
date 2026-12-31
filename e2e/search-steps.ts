import { expect, type Page } from "@playwright/test";
import { headers } from "./application-steps.ts";

export const funder = "Beispielstiftung Ahorn";
export const program = "Ahornfonds";
export const source = "https://example.invalid/ahorn";
export const passage = 'Abschnitt 4 <angebot data-test="text">';

export const post = async (page: Page, path: string, data: object, status = 201) => {
  const response = await page.request.post(path, { headers, data });
  expect(response.status(), `${path} ${await response.text()}`).toBe(status);
  return response.json();
};

export const lead = async (page: Page, name: string, url: string) => {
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

export const searchAssistant = async (page: Page) => {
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

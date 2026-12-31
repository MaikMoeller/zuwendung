import { expect } from "vitest";
import { configured, funding } from "../mcp-test-fixture.ts";

export const at = () => Date.UTC(2026, 11, 31, 23, 30);

/** Reads the answer and checks the status on the way. */
export const read = async (pending: Response | Promise<Response>, status = 200) => {
  const response = await pending;
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(status);
  return body;
};

export const emptyKeyData = {
  fundingType: null,
  fundingRate: null,
  ownShare: null,
  eligibleCosts: null,
  earlyStart: null,
  reportingDuties: null,
  effort: null,
  deadlineRule: null,
  deadlineFrom: null,
};

export const fitFixture = async () => {
  const f = await configured();
  const user = f.sqlite.query("SELECT id FROM user").get() as { id: string };
  const lead = async (fields: object = {}) => {
    const body = { ...funding, confirmDuplicate: true, ...fields };
    return (await read(f.api("/treffer", "POST", body), 201)).row.id as string;
  };
  const idea = async (title = "Sternwarte für alle") =>
    (await read(f.api("/ideen", "POST", { title }), 201)).idea;
  const linked = async (trefferId: string, title?: string) => {
    const entry = await idea(title);
    await read(f.api(`/treffer/${trefferId}/ideen/${entry.id}`, "PUT"));
    return entry;
  };
  const condition = async (trefferId: string, kind: "verein" | "projekt", text = "Testregel") => {
    const body = { kind, text, source: "Richtlinie Abschnitt 1" };
    return (await read(f.api(`/treffer/${trefferId}/bedingungen`, "POST", body), 201)).condition;
  };
  const passung = (trefferId: string) => read(f.api(`/treffer/${trefferId}/passung`));
  /** The content versions a person reads while rating. */
  const seen = async (trefferId: string, conditionId: string, ideaId: string | null) => {
    const view = await passung(trefferId);
    const row = view.conditions.find(({ id }: { id: string }) => id === conditionId);
    const entry = view.ideas.find(({ id }: { id: string }) => id === ideaId);
    return {
      conditionVersion: row.contentVersion as number,
      subjectVersion: (entry?.subjectVersion ?? view.profileVersion) as number,
    };
  };
  /** The stamp of the profile or an idea, as an access reads it before rating. */
  const stamp = async (token: string, ideaId: string | null): Promise<string> => {
    const name = ideaId === null ? "profil_lesen" : "ideen_lesen";
    const { structuredContent } = await f.tool(token, name);
    if (ideaId === null) return structuredContent.stamp;
    return structuredContent.rows.find(({ id }: { id: string }) => id === ideaId).stamp;
  };
  return { ...f, seen, stamp, userId: user.id, lead, idea, linked, condition, passung };
};

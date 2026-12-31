import { fitFixture, read } from "../fit/test-fixture.ts";
import { funding } from "../mcp-test-fixture.ts";

export const page = funding.sourceUrl;
export const deadline = (day: string, more: object = {}) => ({
  group: "frist",
  value: {
    deadlineState: "bekannt",
    deadline: day,
    deadlineRule: null,
    deadlineFrom: null,
    deadlineFixed: false,
    ...more,
  },
});
export const hash = "a".repeat(64);

/** A club with one access per right and short ways to the new tools and routes. */
export const searchFixture = async () => {
  const f = await fitFixture();
  const search = await f.issue("suche");
  const write = await f.issue("schreiben");
  const call = async (name: string, args: object = {}, token = search.token) => {
    const { structuredContent } = await f.tool(token, name, args);
    return structuredContent;
  };
  const propose = (trefferId: string, change: object, more: object = {}) =>
    call("aenderung_vorschlagen", {
      trefferId,
      change,
      passage: "Richtlinie Abschnitt 4",
      sourceUrl: page,
      checkedAt: "2027-01-01",
      ...more,
    });
  const order = (token?: string) => call("suchauftrag_lesen", {}, token);
  const report = (parts: string[], remark = "") =>
    call("suchlauf_melden", {
      parts,
      numbers: { newPrograms: 0, changes: 0, sources: 0, ratings: 0 },
      remark,
    });
  /** The version a person reads right now, for a proposal that is gone any will do. */
  const versionOf = (id: string) =>
    f.sqlite
      .query<{ version: number }, [string]>("SELECT version FROM change_proposal WHERE id = ?")
      .get(id)?.version ?? 1;
  const accept = (id: string, status = 200, version = versionOf(id)) =>
    read(f.api(`/suche/aenderungen/${id}/annehmen`, "POST", { version }), status);
  const reject = (id: string, body: object = {}, status = 200) =>
    read(
      f.api(`/suche/aenderungen/${id}/verwerfen`, "POST", { version: versionOf(id), ...body }),
      status,
    );
  const pursue = async (trefferId: string) => {
    const body = { version: 1, ideaId: null, deadlineState: "bekannt", deadline: "2027-01-03" };
    const answer = await read(f.api(`/treffer/${trefferId}/akten`, "POST", body), 201);
    return answer.akteId as string;
  };
  const turnDown = (trefferId: string) =>
    f.sqlite.run(
      "UPDATE treffer SET status = 'abgelehnt', rejection_reason = 'Zu klein' WHERE id = ?",
      [trefferId],
    );
  const overview = () => read(f.api("/suche"));
  const program = (id: string) => read(f.api(`/treffer/${id}`));
  const day = (value: string) => {
    f.time.now = Date.parse(`${value}T10:00:00Z`);
  };
  return {
    ...f,
    search,
    write,
    call,
    propose,
    order,
    report,
    accept,
    reject,
    overview,
    program,
    day,
    pursue,
    turnDown,
  };
};

import { expect, it } from "vitest";
import { funding } from "../mcp-test-fixture.ts";
import { fitFixture, read } from "./test-fixture.ts";

const twoGivers = async (target: object, source: object) => {
  const f = await fitFixture();
  await f.lead({ giver: "Stiftung Ziel", name: "Fonds Eins" });
  await f.lead({ giver: "Stiftung Quelle", name: "Fonds Zwei" });
  const { rows } = await read(f.api("/foerdergeber"));
  const [to, from] = ["Stiftung Ziel", "Stiftung Quelle"].map((name) =>
    rows.find((row: { name: string }) => row.name === name),
  );
  const store = (id: string, texts: object) =>
    f.sqlite.run("UPDATE giver SET focus = ?, region = ? WHERE id = ?", [
      ...(Object.values({ focus: "", region: "", ...texts }) as string[]),
      id,
    ]);
  store(to.id, target);
  store(from.id, source);
  const merge = (status = 200) => {
    const body = { version: 1, sourceId: from.id, sourceVersion: 1 };
    return read(f.api(`/foerdergeber/${to.id}/zusammenfuehren`, "POST", body), status);
  };
  return { ...f, targetId: to.id as string, merge };
};

it("keeps both focus and region texts when two givers are merged", async () => {
  const f = await twoGivers(
    { focus: "Bildung", region: "Testkreis" },
    { focus: "Naturschutz", region: "Testkreis" },
  );
  const { giver } = await f.merge();
  expect(giver.focus).toBe("Bildung\n\nStiftung Quelle: Naturschutz");
  expect(giver.region).toBe("Testkreis");
});

it("changes nothing when the joined texts do not fit", async () => {
  const f = await twoGivers({ region: "a".repeat(600) }, { region: "b".repeat(600) });
  const before = f.sqlite.query("SELECT * FROM giver ORDER BY id").all();
  expect(await f.merge(400)).toEqual({ error: "merge_text_too_long" });
  expect(f.sqlite.query("SELECT * FROM giver ORDER BY id").all()).toEqual(before);
});

it("links no idea when an assistant's rating cannot be stored", async () => {
  const f = await fitFixture();
  const lead = await f.lead();
  const club = await f.condition(lead, "verein");
  const idea = await f.idea("Lose Idee");
  const { token } = await f.issue("schreiben");
  for (const conditionId of [club.id, "unknown"]) {
    const subjectStamp = await f.stamp(token, idea.id);
    const args = { trefferId: lead, conditionId, conditionVersion: 1, ideaId: idea.id };
    const rating = { ...args, subjectStamp, rating: "erfuellt", reason: "Passt" };
    const answer = await f.tool(token, "bewertung_vorschlagen", rating);
    expect(answer.structuredContent).toHaveProperty("error");
  }
  expect((await f.passung(lead)).ideas).toEqual([]);
});

it("drops the giver page of a case when its giver is cleared", async () => {
  const f = await fitFixture();
  const fields = { ...funding, notes: "", status: "entwurf" };
  const { row } = await read(f.api("/akten", "POST", fields), 201);
  const giverOf = () => f.sqlite.query("SELECT giver, giver_id FROM akte").get();
  const { status: _status, ...rest } = fields;
  await read(f.api(`/akten/${row.id}`, "PUT", { ...rest, giver: null, version: 1 }));
  expect(giverOf()).toEqual({ giver: null, giver_id: null });
});

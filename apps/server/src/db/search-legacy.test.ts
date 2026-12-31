import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { expect, it } from "vitest";
import { stampOldRatings } from "../suche/pairs.ts";
import { readOrder } from "../suche/run.ts";
import { assignMissingSources } from "../suche/sources.ts";
import { page } from "../suche/test-fixture.ts";
import { migrate } from "./migrate.ts";
import { migrations } from "./migrations.gen.ts";

function oldDb(sources: unknown[]) {
  const sqlite = new Database(":memory:", { strict: true });
  migrate(sqlite, migrations.slice(0, 9));
  sqlite.run("INSERT INTO giver (id,name,sources) VALUES ('g','Testfonds',?)", [
    JSON.stringify(sources),
  ]);
  return sqlite;
}
const oldSource = { url: page, checkedOn: "2026-01-01", nextCheckOn: null };

it("keeps an entry without an address instead of dropping it", () => {
  using db = oldDb([oldSource, { checkedOn: "2026-12-24", nextCheckOn: "2027-01-15" }]);
  migrate(db, migrations);
  expect(db.query("SELECT url FROM source").values()).toEqual([[page]]);
  expect(JSON.parse(String(db.query("SELECT sources FROM giver").values()[0]?.[0]))).toEqual([
    { checkedOn: "2026-12-24", nextCheckOn: "2027-01-15" },
  ]);
});

it("a damaged date on one legacy source does not block all other givers at startup", () => {
  using db = oldDb([oldSource, { ...oldSource, url: `${page}2`, checkedOn: "2026-02-31" }]);
  expect(() => migrate(db, migrations)).not.toThrow();
  expect(db.query("SELECT checked_on FROM source WHERE url = ?").values(page)).toEqual([
    ["2026-01-01"],
  ]);
});

it("an unusable legacy URL never enters the search order", () => {
  using sqlite = oldDb([oldSource, { ...oldSource, url: "keine Adresse" }]);
  migrate(sqlite, migrations);
  const db = drizzle(sqlite);
  assignMissingSources(db);
  expect(readOrder(db, "2027-01-01", "suche").sources.map((s) => s.url)).toEqual([page]);
});

it("a visible profile change reopens a pre-0009 assessment", () => {
  using sqlite = oldDb([]);
  sqlite.run(`INSERT INTO treffer (id,name,giver,giver_id,kind,source_url,checked_at,rationale,status)
    VALUES ('t','Testfonds','Testfonds','g','Stiftung','https://example.invalid/a','2026-12-31','Test','neu')`);
  sqlite.run(`INSERT INTO condition (id,treffer_id,kind,text,source,state)
    VALUES ('c','t','verein','Regel','Abschnitt 1','bestaetigt')`);
  sqlite.run(`INSERT INTO assessment (id,condition_id,condition_kind,rating,reason,state,
    condition_version,subject_version,author_name,assessed_at)
    VALUES ('r','c','verein','erfuellt','Test','bestaetigt',1,1,'Testperson',1)`);
  migrate(sqlite, migrations);
  const db = drizzle(sqlite);
  stampOldRatings(db);
  expect(readOrder(db, "2027-01-01", "suche").ratings).toEqual([]);
  sqlite.run(
    "INSERT INTO profile_state (id,version) VALUES (1,2) ON CONFLICT(id) DO UPDATE SET version=2",
  );
  sqlite.run(
    "INSERT INTO profile_field (field,text,released,version) VALUES ('rechtsform','Verein',1,3)",
  );
  expect(readOrder(db, "2027-01-01", "suche").ratings).toMatchObject([{ conditionId: "c" }]);
});

it("duplicate manual pages with identical check dates retain the one planned reminder", () => {
  const s = { ...oldSource, url: "https://sub.REFLECTA.org./angebot" };
  using sqlite = oldDb([s]);
  sqlite.run("INSERT INTO giver (id,name,sources) VALUES ('z','Zweiter',?)", [
    JSON.stringify([{ ...s, nextCheckOn: "2027-01-15" }]),
  ]);
  migrate(sqlite, migrations);
  const db = drizzle(sqlite);
  assignMissingSources(db);
  assignMissingSources(db);
  expect(sqlite.query("SELECT rhythm,next_check_on FROM source").values()).toEqual([
    ["aus", "2027-01-15"],
  ]);
});

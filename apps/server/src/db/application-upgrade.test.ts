import { Database } from "bun:sqlite";
import { expect, it } from "vitest";
import { migrate } from "./migrate.ts";
import { migrations } from "./migrations.gen.ts";

it("preserves populated package 3 data and protects every stored approval", () => {
  using db = new Database(":memory:", { strict: true });
  db.run("PRAGMA foreign_keys = ON");
  migrate(db, migrations.slice(0, 4));
  db.run("INSERT INTO club VALUES (1, 'Testverein')");
  db.run(`INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
    VALUES ('u', 'Testperson', 'test@example.invalid', 0, 1, 1),
           ('v', 'Andere Person', 'other@example.invalid', 0, 1, 1)`);
  db.run("INSERT INTO akte (id, name, notes) VALUES ('a', 'Alte Akte', 'Notiz')");
  db.run(`INSERT INTO mcp_access (id, name, right, person_id, hash, display, created_at, expires_at)
    VALUES ('x', 'Testsuche', 'suche', 'v', 'test-hash', 'zw_test', 1, 2)`);
  const tables = ["club", "user", "akte", "mcp_access"];
  const read = () => tables.map((table) => db.query(`SELECT * FROM ${table}`).all());
  const before = read();
  migrate(db, migrations);
  migrate(db, migrations);
  // Package 7 only adds empty columns, kept rows gain them as null.
  before[2] =
    before[2]?.map((row) => ({ ...(row as object), giver_id: null, idea_id: null })) ?? [];
  expect(read()).toEqual(before);
  expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  db.run(`INSERT INTO application_snapshot
    (id, akte_id, actor_id, actor_name, approved_at, checksum, source_hash, payload)
    VALUES ('s', 'a', 'u', 'Testperson', 20, lower(hex(zeroblob(32))), lower(hex(zeroblob(32))), '{}')`);
  db.run("INSERT INTO application (akte_id, content, approval_id) VALUES ('a', '{}', 's')");
  expect(() => db.run("UPDATE application_snapshot SET payload = '{\"changed\":true}'")).toThrow(
    "immutable",
  );
  expect(() => db.run("DELETE FROM application_snapshot")).toThrow("immutable");
  expect(() =>
    db.run("INSERT OR REPLACE INTO application_snapshot SELECT * FROM application_snapshot"),
  ).toThrow("immutable");
  expect(() => db.run("UPDATE application SET version = 0")).toThrow("CHECK");
  db.run("DELETE FROM user WHERE id = 'u'");
  expect(db.query("SELECT approval_id FROM application").get()).toEqual({ approval_id: null });
  expect(db.query("SELECT actor_id FROM application_snapshot").get()).toEqual({ actor_id: "u" });
});

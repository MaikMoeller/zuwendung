import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { expect, it } from "vitest";
import { caseAssignment } from "../deadlines/service.ts";
import { migrate } from "./migrate.ts";
import { migrations } from "./migrations.gen.ts";

it("adds deadline tables while preserving populated data, approvals and existing triggers", () => {
  using sqlite = new Database(":memory:", { strict: true });
  sqlite.exec("PRAGMA foreign_keys = ON; PRAGMA recursive_triggers = ON;");
  migrate(sqlite, migrations.slice(0, 5));
  sqlite.run("INSERT INTO club VALUES (1, 'Testverein')");
  sqlite.run(`INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
    VALUES ('u', 'Testperson', 'person@example.invalid', 0, 1, 1),
           ('v', 'Andere Person', 'other@example.invalid', 0, 1, 1)`);
  sqlite.run(
    "INSERT INTO akte (id, name, deadline_state, deadline) VALUES ('a', 'Alte Akte', 'bekannt', '2027-01-03')",
  );
  sqlite.run(`INSERT INTO application_snapshot
    (id, akte_id, actor_id, actor_name, approved_at, checksum, source_hash, payload)
    VALUES ('s', 'a', 'u', 'Testperson', 20, lower(hex(zeroblob(32))), lower(hex(zeroblob(32))), '{}')`);
  sqlite.run("INSERT INTO application (akte_id, content, approval_id) VALUES ('a', '{}', 's')");
  sqlite.run(
    "INSERT INTO application_file (id, name, type, content) VALUES ('f', 'Test.pdf', 'application/pdf', X'3132')",
  );
  sqlite.run(`INSERT INTO protokoll (id, actor, actor_name, timestamp, action, subject)
    VALUES ('p', 'u', 'Testperson', 1, 'akte_created', 'a')`);
  const tables = [
    "club",
    "user",
    "akte",
    "protokoll",
    "application_snapshot",
    "application",
    "application_file",
  ];
  const rows = () => tables.map((table) => sqlite.query(`SELECT * FROM ${table}`).all());
  const triggers = () =>
    sqlite.query("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' ORDER BY name").all();
  const previous = { rows: rows(), triggers: triggers() };
  expect(migrations).toHaveLength(6);
  migrate(sqlite, migrations);
  migrate(sqlite, migrations);
  expect({ rows: rows(), triggers: triggers() }).toEqual(previous);
  expect(sqlite.query("PRAGMA foreign_key_check").all()).toEqual([]);
  expect(
    caseAssignment(drizzle(sqlite), () => 30)("u", "a", { version: 1, assigneeId: "v" }),
  ).toMatchObject({ row: { version: 2 } });
  expect(sqlite.query("SELECT approval_id, version FROM application").get()).toEqual({
    approval_id: "s",
    version: 1,
  });
  sqlite.run("DELETE FROM user WHERE id = 'v'");
  expect(sqlite.query("SELECT assignee_id FROM case_assignee").get()).toEqual({
    assignee_id: null,
  });
  sqlite.run("UPDATE akte SET deadline = '2027-01-04'");
  expect(sqlite.query("SELECT approval_id, version FROM application").get()).toEqual({
    approval_id: null,
    version: 2,
  });
  expect(() => sqlite.run("UPDATE application_snapshot SET payload = '{}'")).toThrow("immutable");
});

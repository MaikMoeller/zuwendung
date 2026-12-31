import { Database } from "bun:sqlite";
import { expect, it } from "vitest";
import { migrate } from "./migrate.ts";
import { migrations } from "./migrations.gen.ts";

it("upgrades populated package 1 data and preserves keys and triggers", () => {
  const db = new Database(":memory:", { strict: true });
  try {
    db.run("PRAGMA foreign_keys = ON");
    db.run("PRAGMA recursive_triggers = ON");
    migrate(db, migrations.slice(0, 2));
    db.run(`INSERT INTO treffer
      (id, name, giver, kind, source_url, checked_at, deadline_state, deadline, amount_state, amount_cents, rationale, status)
      VALUES ('t', 'Testfonds', 'Testgeber', 'stiftung', 'https://example.invalid',
        1798675200000, 'bekannt', '2027-01-03', 'bekannt', 123456, 'Test', 'verfolgt')`);
    db.run(`INSERT INTO treffer
      (id, name, giver, kind, source_url, checked_at, rationale, status, rejection_reason)
      VALUES ('r', 'Testfonds Zwei', 'Testgeber', 'Zuschuss', 'https://example.invalid/zwei',
        1798675200000, 'Test', 'abgelehnt', 'Testgrund')`);
    db.run(
      "INSERT INTO akte VALUES ('a', 'Alte Akte', 't', 'entwurf'), ('m', 'Von Hand', NULL, 'bewilligt')",
    );
    db.run("INSERT INTO protokoll VALUES ('p', 'u', 'Testperson', 1, 'club_created', '1')");
    db.run(`INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
      VALUES ('u', 'Testperson', 'test@example.invalid', 0, 1, 1)`);

    migrate(db, migrations);
    migrate(db, migrations);
    expect(db.query("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(db.query("SELECT * FROM treffer WHERE id = 't'").get()).toMatchObject({
      kind: "Stiftung",
      checked_at: "2026-12-31",
      amount_from_cents: 123456,
      amount_to_cents: 123456,
      version: 1,
      status: "verfolgt",
      deadline: "2027-01-03",
    });
    expect(db.query("SELECT * FROM treffer WHERE id = 'r'").get()).toMatchObject({
      kind: "Sonstiges",
      version: 1,
      status: "abgelehnt",
      rejection_reason: "Testgrund",
      amount_from_cents: null,
      amount_to_cents: null,
    });
    expect(db.query("SELECT * FROM akte WHERE id = 'a'").get()).toMatchObject({
      name: "Alte Akte",
      treffer_id: "t",
      version: 1,
      checked_at: "2026-12-31",
      kind: "Stiftung",
      giver: "Testgeber",
      source_url: "https://example.invalid",
      rationale: "Test",
      amount_from_cents: 123456,
      amount_to_cents: 123456,
      notes: "",
      status: "entwurf",
      external: 0,
    });
    expect(db.query("SELECT * FROM akte WHERE id = 'm'").get()).toMatchObject({
      version: 1,
      status: "bewilligt",
      external: 1,
      source_url: null,
      checked_at: null,
    });
    expect(db.query("SELECT id, action, details FROM protokoll").get()).toEqual({
      id: "p",
      action: "club_created",
      details: null,
    });
    expect(() => db.run("DELETE FROM treffer WHERE id = 't'")).toThrow("FOREIGN KEY");
    // Since package 7 one Treffer may have several Akten.
    db.run("INSERT INTO akte (id, name, treffer_id) VALUES ('b', 'Kopie', 't')");
    expect(db.query("SELECT count(*) AS count FROM akte WHERE treffer_id = 't'").get()).toEqual({
      count: 2,
    });
    expect(() => db.run("UPDATE protokoll SET details = '{}'")).toThrow("append only");
    expect(() => db.run("DELETE FROM protokoll")).toThrow("append only");
    db.run("PRAGMA recursive_triggers = OFF");
    expect(() => db.run("INSERT OR REPLACE INTO protokoll SELECT * FROM protokoll")).toThrow(
      "append only",
    );
    expect(() => db.run("DELETE FROM user")).toThrow("last account");
  } finally {
    db.close();
  }
});

it("upgrades populated package 2 data and cascades access deletion only for the removed owner", () => {
  const db = new Database(":memory:", { strict: true });
  try {
    db.run("PRAGMA foreign_keys = ON");
    db.run("PRAGMA recursive_triggers = ON");
    migrate(db, migrations.slice(0, 3));
    db.run("INSERT INTO club VALUES (1, 'Testverein')");
    db.run(`INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
      VALUES ('u', 'Testperson', 'test@example.invalid', 0, 1, 1),
             ('v', 'Zweite Testperson', 'other@example.invalid', 0, 1, 1)`);
    db.run(`INSERT INTO treffer (id, name, giver, kind, source_url, checked_at, rationale)
      VALUES ('t', 'Testfonds', 'Testgeber', 'Stiftung', 'https://example.invalid', '2026-12-31', 'Test')`);
    db.run(
      "INSERT INTO akte (id, name, treffer_id, notes) VALUES ('a', 'Alte Akte', 't', 'Notiz')",
    );
    db.run(
      "INSERT INTO protokoll (id, actor, actor_name, timestamp, action, subject) VALUES ('p', 'u', 'Testperson', 1, 'treffer_created', 't')",
    );
    const tables = ["club", "user", "treffer", "akte", "protokoll"];
    const read = () => tables.map((table) => db.query(`SELECT * FROM ${table}`).all());
    const before = read();
    migrate(db, migrations);
    migrate(db, migrations);
    // Package 7 only adds empty columns, kept rows gain them as null.
    const added = [
      "giver_id",
      "funding_type",
      "funding_rate",
      "own_share",
      "eligible_costs",
      "early_start",
      "reporting_duties",
      "effort",
      "deadline_rule",
      "deadline_from",
      "deadline_fixed",
    ];
    const empty = (names: string[]) => Object.fromEntries(names.map((name) => [name, null]));
    const gained = [
      [2, added],
      [3, ["giver_id", "idea_id"]],
    ] as const;
    for (const [index, names] of gained)
      before[index] =
        before[index]?.map((row) => ({ ...(row as object), ...empty([...names]) })) ?? [];
    expect(read()).toEqual(before);
    expect(db.query("SELECT * FROM mcp_access").all()).toEqual([]);
    db.run(`INSERT INTO mcp_access (id, name, right, person_id, hash, display, created_at, expires_at)
      VALUES ('x', 'Testsuche', 'suche', 'u', 'test-hash-x', 'zw_test', 1, 2),
             ('y', 'Testschreiben', 'schreiben', 'v', 'test-hash-y', 'zw_demo', 1, 2)`);
    db.run("DELETE FROM user WHERE id = 'u'");
    expect(db.query("SELECT id FROM mcp_access").all()).toEqual([{ id: "y" }]);
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(() => db.run("DELETE FROM protokoll")).toThrow("append only");
  } finally {
    db.close();
  }
});

import { Database } from "bun:sqlite";
import { expect, it } from "vitest";
import { migrate } from "./migrate.ts";
import { migrations } from "./migrations.gen.ts";

it("adds room for one logo and keeps the club data", () => {
  const sqlite = new Database(":memory:", { strict: true });
  try {
    sqlite.exec("PRAGMA foreign_keys = ON; PRAGMA recursive_triggers = ON;");
    migrate(sqlite, migrations.slice(0, 10));
    sqlite.run("INSERT INTO club VALUES (1, 'Testverein')");
    sqlite.run("INSERT INTO profile_field VALUES ('satzungszwecke', 'Kunst fördern', 1, 3)");
    const rows = () =>
      ["club", "profile_field"].map((table) => sqlite.query(`SELECT * FROM ${table}`).all());
    const before = rows();
    migrate(sqlite, migrations);
    migrate(sqlite, migrations);
    expect(rows()).toEqual(before);
    expect(sqlite.query("PRAGMA foreign_key_check").all()).toEqual([]);

    const insert = (id: number, bytes: number) =>
      sqlite.run("INSERT INTO club_logo (id, content, version) VALUES (?, zeroblob(?), 'a')", [
        id,
        bytes,
      ]);
    expect(() => insert(2, 1)).toThrow();
    expect(() => insert(1, 0)).toThrow();
    expect(() => insert(1, 200 * 1024 + 1)).toThrow();
    insert(1, 200 * 1024);
  } finally {
    sqlite.close();
  }
});

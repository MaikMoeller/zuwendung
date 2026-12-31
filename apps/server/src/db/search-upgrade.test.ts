import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { subjectStamp } from "../fit/stamp.ts";
import { migrate } from "./migrate.ts";
import { migrations } from "./migrations.gen.ts";
import { openDatabase } from "./open.ts";

let folder: string;
let path: string;

const sources = (entries: [string, string | null, string | null][]) =>
  JSON.stringify(entries.map(([url, checkedOn, nextCheckOn]) => ({ url, checkedOn, nextCheckOn })));

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "search-upgrade-"));
  path = join(folder, "test.db");
  using db = new Database(path, { strict: true });
  db.run("PRAGMA foreign_keys = ON");
  migrate(db, migrations.slice(0, 9));
  db.run("INSERT INTO club VALUES (1, 'Testverein')");
  db.run(`INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
    VALUES ('u', 'Testperson', 'test@example.invalid', 0, 1, 1)`);
  const giver = db.query("INSERT INTO giver (id, name, sources) VALUES (?, ?, ?)");
  giver.run(
    "g1",
    "Stiftung Möwenfeld",
    sources([
      ["https://example.invalid/a", "2026-10-01", "2027-02-01"],
      ["https://EXAMPLE.invalid/b#oben", "2026-12-01", null],
      ["https://example.invalid/b", "2026-11-01", null],
    ]),
  );
  giver.run(
    "g2",
    "Fonds Dünenweg",
    sources([
      ["https://example.invalid/a", "2026-12-15", null],
      ["https://foerderung.d-s-e-e.de/seite", null, "2027-01-04"],
    ]),
  );
  giver.run("g3", "Ohne Quellen", "[]");
  const lead = db.query(`INSERT INTO treffer (id, name, giver, giver_id, kind, source_url,
    checked_at, rationale, status) VALUES (?, ?, 'Stiftung', ?, 'Stiftung', ?, '2026-12-31', 'Test', 'verfolgt')`);
  lead.run("t1", "Testfonds", "g1", "https://example.invalid/programm");
  lead.run("t2", "Zweitfonds", "g2", "https://example.invalid/a#frist");
  db.run(`INSERT INTO akte (id, name, giver, treffer_id) VALUES ('a', 'Akte A', 'Stiftung', 't1')`);
  db.run(`INSERT INTO application_snapshot
    (id, akte_id, actor_id, actor_name, approved_at, checksum, source_hash, payload)
    VALUES ('s', 'a', 'u', 'Testperson', 20, lower(hex(zeroblob(32))), lower(hex(zeroblob(32))), '{}')`);
  db.run("INSERT INTO application (akte_id, content, approval_id) VALUES ('a', '{}', 's')");
  db.run(`INSERT INTO condition (id, treffer_id, kind, text, source, state)
    VALUES ('c', 't1', 'verein', 'Regel', 'Abschnitt 1', 'bestaetigt')`);
  db.run(`INSERT INTO assessment (id, condition_id, condition_kind, rating, reason, state,
    condition_version, subject_version, author_name, assessed_at)
    VALUES ('r', 'c', 'verein', 'erfuellt', 'Test', 'bestaetigt', 1, 1, 'Testperson', 1)`);
});

afterEach(() => {
  // Windows keeps the file locked until the statements of the closed database are collected.
  Bun.gc(true);
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
});

it("moves the sources of the givers once, keeping the newest check and a later plan of a page", () => {
  for (const _run of [1, 2]) {
    const { sqlite } = openDatabase(path);
    try {
      const rows = sqlite
        .query("SELECT url, giver_id, rhythm, checked_on, next_check_on FROM source ORDER BY url")
        .values();
      expect(rows).toEqual([
        ["https://example.invalid/a", "g2", "monatlich", "2026-12-15", "2027-02-01"],
        ["https://example.invalid/b", "g1", "monatlich", "2026-12-01", null],
        ["https://example.invalid/programm", "g1", "monatlich", null, null],
        ["https://foerderung.d-s-e-e.de/seite", "g2", "aus", null, "2027-01-04"],
      ]);
      expect(sqlite.query("SELECT DISTINCT sources FROM giver").values()).toEqual([["[]"]]);
    } finally {
      sqlite.close();
    }
  }
});

it("keeps approvals, ratings and the triggers of older packages", () => {
  const { db, sqlite } = openDatabase(path);
  try {
    const approval = () => sqlite.query("SELECT approval_id FROM application").values();
    expect(approval()).toEqual([["s"]]);
    expect(sqlite.query("SELECT id, search_stamp FROM assessment").values()).toEqual([
      ["r", subjectStamp(db, "suche", null)],
    ]);
    expect(sqlite.query("PRAGMA foreign_key_check").all()).toEqual([]);
    sqlite.run("UPDATE akte SET giver = 'Anderer Geber' WHERE id = 'a'");
    expect(approval()).toEqual([[null]]);
  } finally {
    sqlite.close();
  }
});

it("keeps one open proposal per value and none for a programme that is gone", () => {
  const { sqlite } = openDatabase(path);
  try {
    const add = (id: string) =>
      sqlite.run(
        `INSERT INTO change_proposal (id, treffer_id, change_group, target, old_value, new_value,
          passage, source_url, checked_at, access_name, created_at)
         VALUES (?, 't2', 'frist', 'frist', '{}', '{}', 'S. 1', 'https://example.invalid/a',
          '2026-12-31', 'Testzugang', 1)`,
        [id],
      );
    add("1");
    expect(() => add("2")).toThrow("UNIQUE");
    sqlite.run("UPDATE change_proposal SET state = 'ersetzt' WHERE id = '1'");
    add("2");
    sqlite.run("DELETE FROM treffer WHERE id = 't2'");
    expect(sqlite.query("SELECT id FROM change_proposal").all()).toEqual([]);
  } finally {
    sqlite.close();
  }
});

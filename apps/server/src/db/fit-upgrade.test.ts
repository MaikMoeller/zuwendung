import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { migrate } from "./migrate.ts";
import { migrations } from "./migrations.gen.ts";
import { openDatabase } from "./open.ts";

let folder: string;
let path: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "fit-upgrade-"));
  path = join(folder, "test.db");
  using db = new Database(path, { strict: true });
  db.run("PRAGMA foreign_keys = ON");
  migrate(db, migrations.slice(0, 7));
  db.run("INSERT INTO club VALUES (1, 'Testverein')");
  db.run(`INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
    VALUES ('u', 'Testperson', 'test@example.invalid', 0, 1, 1)`);
  db.run(`INSERT INTO treffer (id, name, giver, kind, source_url, checked_at, rationale, status)
    VALUES ('t', 'Testfonds', 'Stiftung Möwenfeld', 'Stiftung', 'https://example.invalid',
      '2026-12-31', 'Test', 'verfolgt')`);
  db.run(`INSERT INTO akte (id, name, giver, treffer_id)
    VALUES ('a', 'Akte A', 'STIFTUNG MÖWENFELD', 't')`);
  db.run(`INSERT INTO application_snapshot
    (id, akte_id, actor_id, actor_name, approved_at, checksum, source_hash, payload)
    VALUES ('s', 'a', 'u', 'Testperson', 20, lower(hex(zeroblob(32))), lower(hex(zeroblob(32))), '{}')`);
  db.run("INSERT INTO application (akte_id, content, approval_id) VALUES ('a', '{}', 's')");
});

afterEach(() => {
  // Windows keeps the file locked until the statements of the closed database are collected.
  Bun.gc(true);
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
});

it("gives old records one giver, repeatably, without revoking an approval", () => {
  for (const _run of [1, 2]) {
    const { sqlite } = openDatabase(path);
    try {
      const ids = sqlite
        .query("SELECT giver_id FROM treffer UNION ALL SELECT giver_id FROM akte")
        .all() as { giver_id: string }[];
      expect(new Set(ids.map((row) => row.giver_id)).size).toBe(1);
      expect(sqlite.query("SELECT count(*) AS n FROM giver").get()).toEqual({ n: 1 });
      expect(sqlite.query("SELECT approval_id FROM application").get()).toEqual({
        approval_id: "s",
      });
      expect(sqlite.query("PRAGMA foreign_key_check").all()).toEqual([]);
    } finally {
      sqlite.close();
    }
  }
});

it("keeps the approval triggers on the cases after the upgrade", () => {
  const { sqlite } = openDatabase(path);
  try {
    sqlite.run("UPDATE akte SET giver = 'Anderer Geber' WHERE id = 'a'");
    expect(sqlite.query("SELECT approval_id FROM application").get()).toEqual({
      approval_id: null,
    });
  } finally {
    sqlite.close();
  }
});

it("rejects ratings and matches that contradict themselves", () => {
  const { sqlite } = openDatabase(path);
  try {
    sqlite.run(`INSERT INTO idea (id, title) VALUES ('i', 'Testidee')`);
    sqlite.run(`INSERT INTO condition (id, treffer_id, kind, text, source, state)
      VALUES ('c', 't', 'verein', 'Regel', 'Abschnitt 1', 'bestaetigt')`);
    const rate = (id: string, kind: string, idea: string | null) =>
      sqlite.run(
        `INSERT INTO assessment (id, condition_id, condition_kind, idea_id, rating, reason, state,
          condition_version, subject_version, author_name, assessed_at)
         VALUES (?, 'c', ?, ?, 'unklar', 'Test', 'bestaetigt', 1, 1, 'Testperson', 1)`,
        [id, kind, idea],
      );
    expect(() => rate("1", "verein", "i")).toThrow("CHECK");
    expect(() => rate("2", "projekt", "i")).toThrow("FOREIGN KEY");
    rate("3", "verein", null);
    expect(() => rate("4", "verein", null)).toThrow("UNIQUE");
    sqlite.run(`INSERT INTO program_obligation (id, treffer_id, kind, title, timing, source, state)
      VALUES ('p', 't', 'sonstiges', 'Bericht', 'Ende', 'Abschnitt 2', 'bestaetigt')`);
    const match = (decision: string, reason: string | null) =>
      sqlite.run(
        `INSERT INTO obligation_match (akte_id, program_obligation_id, decision, reason,
          decided_by, decided_at) VALUES ('a', 'p', ?, ?, 'Testperson', 1)`,
        [decision, reason],
      );
    expect(() => match("uebernommen", null)).toThrow("CHECK");
    expect(() => match("verworfen", " ")).toThrow("CHECK");
    match("verworfen", "Passt nicht");
    expect(() => match("verworfen", "Noch einmal")).toThrow("UNIQUE");
  } finally {
    sqlite.close();
  }
});

it("adds priority ids without inventing what older records never knew", () => {
  {
    using db = new Database(path, { strict: true });
    db.run("PRAGMA foreign_keys = ON");
    migrate(db, migrations.slice(0, 8));
    db.run(`INSERT INTO treffer_priority (treffer_id, priority, reason, state, author_name, set_at)
      VALUES ('t', 'hoch', 'Test', 'vorschlag', 'Testzugang', 1)`);
    db.run(`INSERT INTO program_obligation (id, treffer_id, kind, title, timing, source, state)
      VALUES ('p', 't', 'sonstiges', 'Bericht', 'Ende', 'Abschnitt 2', 'bestaetigt')`);
    db.run(`INSERT INTO obligation_match (akte_id, program_obligation_id, decision, reason,
      decided_by, decided_at) VALUES ('a', 'p', 'verworfen', 'Passt nicht', 'Testperson', 1)`);
  }
  const { sqlite } = openDatabase(path);
  try {
    const priority = sqlite.query("SELECT id, state, version FROM treffer_priority").get();
    expect(priority).toMatchObject({ id: expect.stringMatching(/^[0-9a-f]{32}$/), version: 1 });
    expect(sqlite.query("SELECT duty_version FROM obligation_match").get()).toEqual({
      duty_version: null,
    });
    expect(sqlite.query("SELECT deadline_fixed FROM treffer").get()).toEqual({
      deadline_fixed: null,
    });
    expect(sqlite.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    sqlite.close();
  }
});

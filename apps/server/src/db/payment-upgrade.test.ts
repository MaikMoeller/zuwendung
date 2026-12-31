import { Database } from "bun:sqlite";
import { beforeEach, expect, it } from "vitest";
import { migrate } from "./migrate.ts";
import { migrations } from "./migrations.gen.ts";

let sqlite: Database;

beforeEach(() => {
  sqlite = new Database(":memory:", { strict: true });
  sqlite.exec("PRAGMA foreign_keys = ON; PRAGMA recursive_triggers = ON;");
  migrate(sqlite, migrations.slice(0, 6));
  sqlite.run("INSERT INTO club VALUES (1, 'Testverein')");
  sqlite.run(
    "INSERT INTO akte (id, name, status) VALUES ('a', 'Akte A', 'bewilligt'), ('b', 'Akte B', 'bewilligt')",
  );
  sqlite.run(`INSERT INTO deadline_entry (id, akte_id, kind, title, due, note)
    VALUES ('d', 'a', 'frist', 'Nachweis', '2027-03-31', '')`);
  sqlite.run("INSERT INTO grant_notice (akte_id, version, granted_cents) VALUES ('a', 1, 70000)");
});

const tables = ["club", "akte", "deadline_entry", "grant_notice"];
const rows = () => tables.map((table) => sqlite.query(`SELECT * FROM ${table}`).all());
// Package 7 only adds empty columns, kept rows gain them as null.
const gained = (before: unknown[][]) =>
  before.map((list, index) =>
    tables[index] === "akte"
      ? list.map((row) => ({ ...(row as object), giver_id: null, idea_id: null }))
      : list,
  );

const upgraded = () => {
  migrate(sqlite, migrations);
  sqlite.run(`INSERT INTO grant_plan_item (id, akte_id, position, label, planned_cents)
    VALUES ('ia', 'a', 0, 'Material', 100000), ('ib', 'b', 0, 'Material', 100000)`);
  pay("p", "ausgabe", 100_000);
};
const pay = (id: string, role: string, cents: number, link: string | null = null) =>
  sqlite.run(
    `INSERT INTO payment (id, year, number, role, date, name, purpose, amount_cents, account, checked, akte_id, refund_of)
     VALUES (?, 2026, ?, ?, '2026-05-01', 'Testladen', 'Material', ?, 'TEST', 1, ?, ?)`,
    [id, id, role, cents, role === "foerderung" ? link : null, role === "erstattung" ? link : null],
  );
const allocate = (
  id: string,
  akte: "a" | "b",
  project: number,
  funded: number,
  state = "bestaetigt",
) =>
  sqlite.run(
    `INSERT INTO allocation (id, payment_id, akte_id, item_id, project_cents, funded_cents, state, created_by)
     VALUES (?, 'p', ?, ?, ?, ?, ?, 'Testperson')`,
    [id, akte, `i${akte}`, project, funded, state],
  );

it("adds the payment and report tables and keeps populated data", () => {
  const previous = rows();
  migrate(sqlite, migrations);
  migrate(sqlite, migrations);
  expect(rows()).toEqual(gained(previous));
  expect(sqlite.query("PRAGMA foreign_key_check").all()).toEqual([]);
});

it("counts an expense over all grants up to the cent it was paid", () => {
  upgraded();
  allocate("1", "a", 100_000, 70_000);
  allocate("2", "b", 100_000, 30_000);
  expect(sqlite.query("SELECT * FROM payment_usage").all()).toEqual([
    { payment_id: "p", paid_cents: 100_000, funded_cents: 100_000, project_cents: 100_000 },
  ]);
  expect(() => sqlite.run("UPDATE allocation SET funded_cents = 30001 WHERE id = '2'")).toThrow(
    "allocation exceeds payment",
  );
  expect(() => allocate("3", "a", 1, 0)).toThrow("allocation exceeds payment");
  expect(() => sqlite.run("UPDATE payment SET amount_cents = 99999 WHERE id = 'p'")).toThrow(
    "allocation exceeds payment",
  );
});

it("ignores proposals until a person confirms them", () => {
  upgraded();
  allocate("1", "a", 100_000, 100_000);
  allocate("2", "b", 100_000, 100_000, "vorschlag");
  expect(() => sqlite.run("UPDATE allocation SET state = 'bestaetigt' WHERE id = '2'")).toThrow(
    "allocation exceeds payment",
  );
});

it("lowers the limit by refunds and rejects one that no longer fits", () => {
  upgraded();
  allocate("1", "a", 90_000, 90_000);
  pay("r", "erstattung", 10_000, "p");
  expect(() => pay("r2", "erstattung", 1, "p")).toThrow("allocation exceeds payment");
  expect(() => sqlite.run("UPDATE payment SET amount_cents = 10001 WHERE id = 'r'")).toThrow(
    "allocation exceeds payment",
  );
  expect(() => pay("r3", "erstattung", 1, "r")).toThrow("refund needs an expense");
});

it("allocates only expenses and only to positions of the same case", () => {
  upgraded();
  pay("f", "foerderung", 70_000, "a");
  expect(() =>
    sqlite.run(`INSERT INTO allocation (id, payment_id, akte_id, item_id, project_cents, funded_cents, state, created_by)
      VALUES ('1', 'f', 'a', 'ia', 1, 0, 'vorschlag', 'Testperson')`),
  ).toThrow("only expenses can be allocated");
  expect(() =>
    sqlite.run(`INSERT INTO allocation (id, payment_id, akte_id, item_id, project_cents, funded_cents, state, created_by)
      VALUES ('1', 'p', 'a', 'ib', 1, 0, 'vorschlag', 'Testperson')`),
  ).toThrow("FOREIGN KEY");
  allocate("1", "a", 1, 0, "vorschlag");
  expect(() =>
    sqlite.run("UPDATE payment SET role = 'foerderung', akte_id = 'a' WHERE id = 'p'"),
  ).toThrow("only expenses can be allocated");
});

it("does not store income without a role", () => {
  upgraded();
  expect(() => pay("x", "spende", 100)).toThrow("payment_role");
  expect(() => pay("x", "foerderung", 100)).toThrow("payment_role");
});

it("does not replace a stored payment past the limits", () => {
  upgraded();
  allocate("1", "a", 100_000, 100_000);
  for (const id of ["p", "q"])
    expect(() =>
      sqlite.run(
        `INSERT OR REPLACE INTO payment (id, year, number, role, date, name, purpose, amount_cents, account, checked)
         VALUES (?, 2026, 'p', 'ausgabe', '2026-05-01', 'Testladen', 'Material', 1, 'TEST', 1)`,
        [id],
      ),
    ).toThrow("payment already exists");
});

import { expect, it } from "vitest";
import { openDatabase } from "./open.ts";

it("allows appends and refuses updates, deletes, and replacement inserts in the protocol", () => {
  const { sqlite } = openDatabase(":memory:");
  try {
    const append =
      "INSERT INTO protokoll (id, actor, actor_name, timestamp, action, subject) VALUES ('one', 'actor', 'Testperson', 1, 'created', 'subject')";
    sqlite.run(append);
    expect(() => sqlite.run("UPDATE protokoll SET action = 'changed'")).toThrow("append only");
    expect(() => sqlite.run("DELETE FROM protokoll")).toThrow("append only");
    sqlite.run("PRAGMA recursive_triggers = OFF");
    expect(() => sqlite.run(append.replace("INSERT", "INSERT OR REPLACE"))).toThrow("append only");
    expect(() =>
      sqlite.run(
        "INSERT OR REPLACE INTO protokoll (rowid, id, actor, actor_name, timestamp, action, subject) VALUES (1, 'two', 'actor', 'Testperson', 1, 'changed', 'subject')",
      ),
    ).toThrow("append only");
    expect(sqlite.query("SELECT action FROM protokoll").get()).toEqual({ action: "created" });
  } finally {
    sqlite.close();
  }
});

it("protects the last user at database level", () => {
  const { sqlite } = openDatabase(":memory:");
  try {
    sqlite.run(
      "INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES ('one', 'Testperson', 'one@example.invalid', 0, 1, 1)",
    );
    expect(() => sqlite.run("DELETE FROM user")).toThrow("last account");
  } finally {
    sqlite.close();
  }
});

it("enforces explicit unknown states and whole cents", () => {
  const { sqlite } = openDatabase(":memory:");
  try {
    sqlite.run(
      "INSERT INTO treffer (id, name, giver, kind, source_url, checked_at, rationale) VALUES ('one', 'Treffer', 'Testgeber', 'Stiftung', 'https://example.invalid', '2027-01-01', 'Test')",
    );
    expect(sqlite.query("SELECT deadline_state, amount_state FROM treffer").get()).toEqual({
      deadline_state: "unklar",
      amount_state: "unklar",
    });
    expect(() =>
      sqlite.run("UPDATE treffer SET amount_state = 'bekannt', amount_from_cents = 1.5"),
    ).toThrow("treffer_amount");
    expect(() => sqlite.run("UPDATE treffer SET deadline_state = 'bekannt'")).toThrow(
      "treffer_deadline",
    );
    for (const deadline of ["", "bald", "2027-02-30", "2027-3-1", "31.03.2027"])
      expect(() =>
        sqlite.run("UPDATE treffer SET deadline_state = 'bekannt', deadline = ?", [deadline]),
      ).toThrow("treffer_deadline");
    sqlite.run("UPDATE treffer SET deadline_state = 'bekannt', deadline = '2027-03-31'");
    expect(() => sqlite.run("UPDATE treffer SET deadline_state = 'laufend'")).toThrow(
      "treffer_deadline",
    );
    sqlite.run("UPDATE treffer SET deadline_state = 'laufend', deadline = NULL");
    sqlite.run("UPDATE treffer SET amount_state = 'bekannt', amount_from_cents = 0");
  } finally {
    sqlite.close();
  }
});

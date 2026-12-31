import { expect, it } from "vitest";
import { fixture } from "./app-test-fixture.ts";

const funding = {
  name: "Testfonds",
  giver: "Stiftung Testwiese",
  kind: "Stiftung",
  sourceUrl: "https://example.invalid/testfonds",
  checkedAt: "2026-12-31",
  deadlineState: "bekannt",
  deadline: "2027-01-03",
  amountState: "bekannt",
  amountFromCents: 123456,
  amountToCents: null,
  rationale: "Testbegründung",
};
const pursuit = { version: 1, ideaId: null, deadlineState: "bekannt", deadline: funding.deadline };

it("requires a session on every funding route", async () => {
  const { api, sqlite } = fixture();
  try {
    for (const group of ["treffer", "akten"]) {
      const path = `/api/${group}`;
      for (const [url, method] of [
        [path, "GET"],
        [path, "POST"],
        [`${path}/unknown`, "GET"],
        [`${path}/unknown`, "PUT"],
        [`${path}/unknown/status`, "POST"],
      ] as const) {
        expect((await api(url, method)).status, `${method} ${url}`).toBe(401);
      }
    }
  } finally {
    sqlite.close();
  }
});

it("validates leads, identifies duplicates and follows exactly once", async () => {
  const { api, sqlite, setup, signIn } = fixture();
  try {
    expect((await api("/api/setup", "POST", setup)).status).toBe(201);
    const cookie = await signIn();
    const create = (input: object) => api("/api/treffer", "POST", input, cookie);
    for (const bad of [
      { sourceUrl: "file:///test" },
      { checkedAt: "2027-02-30" },
      { amountToCents: 10 },
      { amountFromCents: 1.5 },
      { amountFromCents: null },
      { deadline: null },
      { kind: "Zuschuss" },
    ])
      expect((await create({ ...funding, ...bad })).status).toBe(400);
    const created = await create(funding);
    expect(created.status).toBe(201);
    const { row } = await created.json();
    const path = `/api/treffer/${row.id}`;
    const duplicate = await create({
      ...funding,
      name: "Zweiter Testfonds",
      sourceUrl: "https://EXAMPLE.invalid/testfonds/?utm_test=1#test",
    });
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toMatchObject({ error: "duplicate", matches: [{ id: row.id }] });
    expect((await create({ ...funding, confirmDuplicate: true })).status).toBe(201);
    expect(
      (await api(path, "PUT", { ...funding, version: 1, name: "Testfonds bearbeitet" }, cookie))
        .status,
    ).toBe(200);
    expect((await api(path, "PUT", { ...funding, version: 1 }, cookie)).status).toBe(409);
    const change = (version: number, status: string, reason?: string) =>
      api(`${path}/status`, "POST", { version, status, reason }, cookie);
    expect((await change(2, "abgelehnt", "   ")).status).toBe(400);
    expect((await change(2, "abgelehnt", "Testabsage")).status).toBe(200);
    expect((await api(path, "PUT", { ...funding, version: 3 }, cookie)).status).toBe(409);
    expect((await change(3, "neu")).status).toBe(200);
    expect((await change(4, "verfolgt")).status).toBe(400);
    const follow = () =>
      api(
        `${path}/akten`,
        "POST",
        { version: 4, ideaId: null, deadlineState: "bekannt", deadline: funding.deadline },
        cookie,
      );
    const responses = await Promise.all([follow(), follow()]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    const lead = await (await api(path, "GET", undefined, cookie)).json();
    expect(lead.row).toMatchObject({
      status: "verfolgt",
      version: 5,
      name: "Testfonds bearbeitet",
    });
    const cases = await (await api("/api/akten", "GET", undefined, cookie)).json();
    expect(cases.rows).toHaveLength(1);
    expect(cases.rows[0]).toMatchObject({
      ...funding,
      name: "Testfonds bearbeitet",
      id: lead.akten[0].id,
      trefferId: row.id,
      external: false,
      status: "entwurf",
    });
    const journal = sqlite
      .query<{ action: string; details: string | null }, [string]>(
        "SELECT action, details FROM protokoll WHERE subject = ? ORDER BY rowid",
      )
      .all(row.id);
    expect(
      journal.map((event) => [event.action, event.details && JSON.parse(event.details)]),
    ).toEqual([
      ["treffer_created", null],
      ["treffer_updated", null],
      ["treffer_status", { status: "abgelehnt", reason: "Testabsage" }],
      ["treffer_status", { status: "neu", reason: "Testabsage" }],
      ["treffer_status", { status: "verfolgt", akteId: lead.akten[0].id }],
    ]);
  } finally {
    sqlite.close();
  }
});

it("keeps notes out of case history and prevents draft submission through every write route", async () => {
  const { api, sqlite, setup, signIn } = fixture();
  try {
    expect((await api("/api/setup", "POST", setup)).status).toBe(201);
    const cookie = await signIn();
    const fields = { ...funding, sourceUrl: null, checkedAt: null, notes: "Private Testnotiz" };
    const manual = (status: string) =>
      api("/api/akten", "POST", { ...fields, status, confirmDuplicate: true }, cookie);
    const response = await manual("entwurf");
    expect(response.status).toBe(201);
    const { row } = await response.json();
    const path = `/api/akten/${row.id}`;
    const change = (url: string, version: number, status: string, reason?: string) =>
      api(`${url}/status`, "POST", { version, status, reason }, cookie);
    expect((await change(path, 1, "eingereicht")).status).toBe(400);
    expect(
      (await api(path, "PUT", { ...fields, version: 1, status: "eingereicht" }, cookie)).status,
    ).toBe(400);
    expect(
      (await api(path, "PUT", { ...fields, notes: "Neue private Testnotiz", version: 1 }, cookie))
        .status,
    ).toBe(200);
    expect((await api(path, "PUT", { ...fields, version: 1 }, cookie)).status).toBe(409);
    expect((await change(path, 2, "verworfen", "Testverwerfen")).status).toBe(200);
    expect((await change(path, 3, "entwurf")).status).toBe(200);
    const detail = await (await api(path, "GET", undefined, cookie)).json();
    expect(detail.row).toMatchObject({
      sourceUrl: null,
      checkedAt: null,
      notes: "Neue private Testnotiz",
      status: "entwurf",
      version: 4,
    });
    expect(
      detail.history.map((entry: { action: string; details: unknown }) => [
        entry.action,
        entry.details,
      ]),
    ).toEqual([
      ["akte_status", { status: "entwurf", reason: "Testverwerfen" }],
      ["akte_status", { status: "verworfen", reason: "Testverwerfen" }],
      ["akte_updated", { notesChanged: true, fieldsChanged: false }],
      ["akte_created", { status: "entwurf", notesChanged: true }],
    ]);
    expect(JSON.stringify(detail.history)).not.toContain("Testnotiz");
    const approved = await (await manual("eingereicht")).json();
    const rejected = await (await manual("eingereicht")).json();
    expect((await change(`/api/akten/${approved.row.id}`, 1, "bewilligt")).status).toBe(200);
    expect((await change(`/api/akten/${approved.row.id}`, 2, "abgeschlossen")).status).toBe(200);
    expect((await change(`/api/akten/${rejected.row.id}`, 1, "abgelehnt")).status).toBe(200);
    expect((await manual("bewilligt")).status).toBe(201);
  } finally {
    sqlite.close();
  }
});

it("rolls back both the lead and the case if writing the case history fails", async () => {
  const { api, sqlite, setup, signIn } = fixture();
  try {
    expect((await api("/api/setup", "POST", setup)).status).toBe(201);
    const cookie = await signIn();
    const { row } = await (await api("/api/treffer", "POST", funding, cookie)).json();
    const { id } = row;
    sqlite.run(`CREATE TRIGGER test_fail_log BEFORE INSERT ON protokoll
      WHEN NEW.action IN ('akte_followed', 'akte_updated')
      BEGIN SELECT RAISE(ABORT, 'test failure'); END`);
    const follow = () => api(`/api/treffer/${id}/akten`, "POST", pursuit, cookie);
    expect((await follow()).status).toBe(500);
    expect(sqlite.query("SELECT status, version FROM treffer").get()).toEqual({
      status: "neu",
      version: 1,
    });
    expect(sqlite.query("SELECT count(*) AS count FROM akte").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT action FROM protokoll ORDER BY rowid").all()).toEqual([
      { action: "club_created" },
      { action: "treffer_created" },
    ]);
    sqlite.run("DROP TRIGGER test_fail_log");
    const followed = await follow();
    expect(followed.status).toBe(201);
    const { akteId } = await followed.json();
    sqlite.run(`CREATE TRIGGER test_fail_log BEFORE INSERT ON protokoll
      WHEN NEW.action = 'akte_updated' BEGIN SELECT RAISE(ABORT, 'test failure'); END`);
    expect(
      (
        await api(
          `/api/akten/${akteId}`,
          "PUT",
          { ...funding, version: 1, notes: "Testnotiz" },
          cookie,
        )
      ).status,
    ).toBe(500);
    expect(sqlite.query("SELECT notes, version FROM akte").get()).toEqual({
      notes: "",
      version: 1,
    });
  } finally {
    sqlite.close();
  }
});

it("finds duplicates across leads and manual cases without reporting linked cases", async () => {
  const { api, sqlite, setup, signIn } = fixture();
  try {
    expect((await api("/api/setup", "POST", setup)).status).toBe(201);
    const cookie = await signIn();
    const lead = (confirmDuplicate = false) =>
      api("/api/treffer", "POST", { ...funding, confirmDuplicate }, cookie);
    const manual = (confirmDuplicate = false) =>
      api(
        "/api/akten",
        "POST",
        {
          ...funding,
          sourceUrl: null,
          status: "eingereicht",
          notes: "",
          confirmDuplicate,
        },
        cookie,
      );
    const created = await manual();
    expect(created.status).toBe(201);
    const { row: external } = await created.json();
    const match = await lead();
    expect(match.status).toBe(409);
    expect(await match.json()).toMatchObject({ matches: [{ id: external.id, group: "akten" }] });
    const { row } = await (await lead(true)).json();
    expect((await api(`/api/treffer/${row.id}/akten`, "POST", pursuit, cookie)).status).toBe(201);
    const duplicate = await manual();
    expect(duplicate.status).toBe(409);
    expect((await duplicate.json()).matches).toMatchObject([
      { id: row.id, group: "treffer" },
      { id: external.id, group: "akten" },
    ]);
    expect((await manual(true)).status).toBe(201);
  } finally {
    sqlite.close();
  }
});

it("rejects embedded NUL in funding text fields before writing to SQLite", async () => {
  const { api, sqlite, setup, signIn } = fixture();
  try {
    expect((await api("/api/setup", "POST", setup)).status).toBe(201);
    const cookie = await signIn();
    for (const key of ["name", "giver", "sourceUrl", "rationale"] as const) {
      expect(
        (
          await api(
            "/api/treffer",
            "POST",
            {
              ...funding,
              [key]: `${funding[key]}\0test`,
            },
            cookie,
          )
        ).status,
        key,
      ).toBe(400);
    }
    const { row } = await (await api("/api/treffer", "POST", funding, cookie)).json();
    expect(
      (
        await api(
          `/api/treffer/${row.id}/status`,
          "POST",
          {
            status: "abgelehnt",
            reason: "\0test",
            version: 1,
          },
          cookie,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await api(
          "/api/akten",
          "POST",
          {
            ...funding,
            notes: "Test\0notiz",
            status: "entwurf",
          },
          cookie,
        )
      ).status,
    ).toBe(400);
    expect(sqlite.query("SELECT action FROM protokoll ORDER BY rowid").all()).toEqual([
      { action: "club_created" },
      { action: "treffer_created" },
    ]);
  } finally {
    sqlite.close();
  }
});

it("rolls back every funding mutation when its protocol insert fails", async () => {
  const { api, sqlite, setup, signIn } = fixture();
  try {
    expect((await api("/api/setup", "POST", setup)).status).toBe(201);
    const cookie = await signIn();
    const write = (url: string, method: string, body: object) =>
      api(`/api${url}`, method, body, cookie);
    const create = async (group: string, body: object) => {
      const response = await write(group, "POST", body);
      expect(response.status).toBe(201);
      return `${group}/${(await response.json()).row.id}`;
    };
    const manual = { ...funding, notes: "", confirmDuplicate: true };
    const fresh = await create("/treffer", funding);
    const rejected = await create("/treffer", { ...funding, confirmDuplicate: true });
    const draft = await create("/akten", { ...manual, status: "entwurf" });
    const discarded = await create("/akten", { ...manual, status: "entwurf" });
    const submitted = await create("/akten", { ...manual, status: "eingereicht" });
    const approved = await create("/akten", { ...manual, status: "bewilligt" });
    expect(
      (
        await write(`${rejected}/status`, "POST", {
          status: "abgelehnt",
          reason: "Test",
          version: 1,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await write(`${discarded}/status`, "POST", {
          status: "verworfen",
          reason: "Test",
          version: 1,
        })
      ).status,
    ).toBe(200);
    const snapshot = () => [
      sqlite.query("SELECT * FROM treffer ORDER BY id").all(),
      sqlite.query("SELECT * FROM akte ORDER BY id").all(),
      sqlite.query("SELECT * FROM protokoll ORDER BY rowid").all(),
    ];
    const before = snapshot();
    sqlite.run(`CREATE TRIGGER test_fail_writes BEFORE INSERT ON protokoll
      BEGIN SELECT RAISE(ABORT, 'test failure'); END`);
    for (const [url, method, body] of [
      ["/treffer", "POST", { ...funding, confirmDuplicate: true }],
      [fresh, "PUT", { ...funding, name: "Teständerung", version: 1 }],
      [`${fresh}/akten`, "POST", pursuit],
      [`${fresh}/status`, "POST", { status: "abgelehnt", reason: "Test", version: 1 }],
      [`${rejected}/status`, "POST", { status: "neu", version: 2 }],
      ["/akten", "POST", { ...manual, status: "entwurf" }],
      [draft, "PUT", { ...funding, notes: "Testnotiz", version: 1 }],
      [`${draft}/status`, "POST", { status: "verworfen", reason: "Test", version: 1 }],
      [`${discarded}/status`, "POST", { status: "entwurf", version: 2 }],
      [`${submitted}/status`, "POST", { status: "bewilligt", version: 1 }],
      [`${submitted}/status`, "POST", { status: "abgelehnt", version: 1 }],
      [`${approved}/status`, "POST", { status: "abgeschlossen", version: 1 }],
    ] as const) {
      expect((await write(url, method, body)).status, `${method} ${url}`).toBe(500);
      expect(snapshot()).toEqual(before);
    }
  } finally {
    sqlite.close();
  }
});

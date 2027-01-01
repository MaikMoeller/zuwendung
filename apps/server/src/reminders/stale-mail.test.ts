import { expect, it } from "vitest";
import { treffer } from "../db/schema.ts";
import { changeProposal, searchSetting, source } from "../db/search-schema.ts";
import { fixture } from "./test-fixture.ts";

it("drops manual source reminders on retry during a pause", async () => {
  const f = fixture(async () => "failed");
  try {
    f.db
      .insert(source)
      .values({
        id: "s",
        url: "https://example.invalid/seite",
        rhythm: "aus",
        nextCheckOn: "2027-01-05",
      })
      .run();
    const queue = f.queue();
    await queue();
    expect(f.mailer.deliver).toHaveBeenCalledTimes(1);
    f.db.insert(searchSetting).values({ id: 1, paused: true }).run();
    f.mailer.deliver.mockClear().mockResolvedValue("sent");
    f.clock.wall += 16 * 60_000;
    await queue();
    expect(f.mailer.deliver).toHaveBeenCalledTimes(0);
  } finally {
    f.sqlite.close();
  }
});

it("rechecks pending run reminders between deliveries", async () => {
  const f = fixture();
  try {
    f.sqlite.run(`INSERT INTO search_run (day,finished_at,access_name,parts,numbers)
      VALUES ('2026-12-01',1,'Test','[]','{}')`);
    // Only the two missing-run reminders, one for the morning and one for the week.
    f.mailer.deliver.mockImplementationOnce(async () => {
      f.db.insert(searchSetting).values({ id: 1, paused: true }).run();
      return "sent";
    });
    await f.queue()();
    expect(f.mailer.deliver).toHaveBeenCalledTimes(1);
  } finally {
    f.sqlite.close();
  }
});

it("does not deliver a rejected deadline proposal on retry", async () => {
  const f = fixture(async () => "failed");
  try {
    const old = {
      deadlineState: "bekannt" as const,
      deadline: "2027-08-01",
      deadlineRule: null,
      deadlineFrom: null,
      deadlineFixed: false,
    };
    const proof = { sourceUrl: "https://example.invalid/fonds", checkedAt: "2027-01-05" };
    f.db
      .insert(treffer)
      .values({
        ...proof,
        ...old,
        deadlineFixed: null,
        id: "t",
        name: "Fonds",
        giver: "Stiftung",
        kind: "Stiftung",
        rationale: "Test",
        status: "verfolgt",
      })
      .run();
    f.db
      .insert(changeProposal)
      .values({
        ...proof,
        id: "p",
        trefferId: "t",
        group: "frist",
        target: "frist",
        oldValue: old,
        newValue: { ...old, deadline: "2027-07-01" },
        passage: "Abschnitt 1",
        accessName: "Test",
        createdAt: 1,
      })
      .run();
    const queue = f.queue();
    await queue();
    expect(f.morning()[0]?.body).toContain("01.07.2027");
    f.db.update(changeProposal).set({ state: "verworfen" }).run();
    f.mailer.deliver.mockClear().mockResolvedValue("sent");
    f.clock.wall += 16 * 60_000;
    await queue();
    expect(f.mailer.deliver).toHaveBeenCalledTimes(0);
  } finally {
    f.sqlite.close();
  }
});

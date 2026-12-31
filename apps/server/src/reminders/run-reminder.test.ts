import { expect, it } from "vitest";
import { fixture as mailbox } from "./test-fixture.ts";

it("a failed missing-run reminder is not delivered during a pause", async () => {
  const f = mailbox(async () => "failed");
  try {
    f.sqlite.run(`INSERT INTO search_run (day,finished_at,access_name,parts,numbers)
      VALUES ('2026-12-01',1,'Test','[]','{}')`);
    const queue = f.queue();
    await queue();
    expect(f.morning()[0]?.body).toContain("Suchlauf");
    f.sqlite.run("INSERT INTO search_setting (id,paused) VALUES (1,1)");
    f.mailer.deliver.mockClear();
    f.mailer.deliver.mockResolvedValue("sent");
    f.clock.wall += 16 * 60_000;
    await queue();
    expect(f.mailer.deliver).toHaveBeenCalledTimes(0);
  } finally {
    f.sqlite.close();
  }
});

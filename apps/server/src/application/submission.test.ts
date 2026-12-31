import { expect, it } from "vitest";
import { smtpMailer } from "./mail.ts";
import { smtpTestServer } from "./smtp-test.ts";
import { email, match, mockUptime, png, setupApplication, timestamp } from "./test-fixture.ts";

const club = "verein@example.invalid";

it("sends the stored MIME bytes twice using separate envelopes, with one winner on a double click", async () => {
  const smtp = await smtpTestServer();
  try {
    const f = await setupApplication(smtpMailer(smtp.url, club));
    using db = f.sqlite;
    const a = await f.makeCase();
    await a.prepare(email);
    await match(await f.form(`${a.path}/dateien`, "Test.png", png, { version: "4" }), 201);
    const view = await a.approve();
    const pdf = await a.request(`/vorschau/pdf?checksum=${view.checksum}`);
    const snapshot = db
      .query<{ mime: Buffer; pdf: Buffer; message_id: string }, []>(
        "SELECT mime, pdf, message_id FROM application_snapshot",
      )
      .get();
    expect(snapshot).toBeTruthy();
    if (!snapshot) throw new Error("Expected approved snapshot");
    expect(Buffer.from(await pdf.arrayBuffer()).equals(snapshot.pdf)).toBe(true);
    const again = await a.request(`/vorschau/pdf?checksum=${view.checksum}`);
    expect(Buffer.from(await again.arrayBuffer()).equals(snapshot.pdf)).toBe(true);
    const send = () => a.request("/versand", "POST", { checksum: view.checksum, confirmed: true });
    const responses = await Promise.all([send(), send()]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(smtp.received.map(({ recipient }) => recipient)).toEqual([email.recipient, club]);
    for (const { raw } of smtp.received) expect(raw.equals(snapshot.mime)).toBe(true);
    const mime = Buffer.from(snapshot.mime).toString("utf8");
    expect(mime).toContain(`Reply-To: ${club}`);
    expect(mime).toContain(`To: ${email.recipient}`);
    expect(mime).not.toContain("Bcc:");
    const encoded = [
      ...mime.matchAll(
        /Content-Transfer-Encoding: base64\r\nContent-Disposition: attachment[^\r\n]*\r\n\r\n([\s\S]*?)\r\n--/g,
      ),
    ];
    expect(encoded.map((part) => Buffer.from(part[1] ?? "", "base64"))).toEqual([
      Buffer.from(snapshot.pdf),
      png,
    ]);
    const submitted = await match(await a.request());
    expect(submitted).toMatchObject({
      status: "eingereicht",
      submission: {
        status: "sent",
        copyStatus: "sent",
        submittedAt: timestamp,
        messageId: snapshot.message_id,
      },
    });
  } finally {
    await smtp.close();
  }
});

it.each([
  ["reject_recipient", "failed"],
  ["reject_data", "failed"],
  ["timeout_before_data", "failed"],
  ["timeout", "uncertain"],
  ["close_after_data", "uncertain"],
] as const)(
  "classifies SMTP %s as %s and only copies after confirmation",
  async (scenario, status) => {
    const smtp = await smtpTestServer((recipient) => (recipient === club ? "accept" : scenario));
    try {
      const f = await setupApplication(
        smtpMailer(smtp.url, club, { connectMs: 1000, socketMs: 250, totalMs: 1500 }),
      );
      using _db = f.sqlite;
      const a = await f.makeCase();
      await a.prepare(email);
      const view = await a.approve();
      const send = () =>
        a.request("/versand", "POST", { checksum: view.checksum, confirmed: true });
      const result = await match(await send());
      expect(result.submission).toMatchObject({ status, copyStatus: null });
      expect(smtp.recipients).toEqual([email.recipient]);
      if (status === "uncertain") {
        await match(await send(), 409);
        await match(
          await a.request("/versand/klaerung", "POST", {
            attemptId: result.submission.id,
            arrived: true,
          }),
        );
        expect(await match(await a.request())).toMatchObject({ status: "eingereicht" });
        expect(smtp.recipients).toEqual([email.recipient, club]);
      } else {
        expect((await match(await send())).submission.status).toBe("failed");
        expect(smtp.recipients).toEqual([email.recipient, email.recipient]);
      }
    } finally {
      await smtp.close();
    }
  },
);

it("retains a successful submission if the club copy is refused", async () => {
  const smtp = await smtpTestServer((recipient) =>
    recipient === club ? "reject_recipient" : "accept",
  );
  try {
    const f = await setupApplication(smtpMailer(smtp.url, club));
    using _db = f.sqlite;
    const a = await f.makeCase();
    await a.prepare(email);
    const view = await a.approve();
    expect(
      await match(
        await a.request("/versand", "POST", { checksum: view.checksum, confirmed: true }),
      ),
    ).toMatchObject({ submission: { status: "sent", copyStatus: "failed" } });
    expect(await match(await a.request())).toMatchObject({ status: "eingereicht" });
  } finally {
    await smtp.close();
  }
});

it("rechecks the source hash and conservatively recovers an interrupted send", async () => {
  const clock = { now: timestamp };
  const uptime = mockUptime();
  const deliver = async () => {
    throw new Error("Unexpected send");
  };
  const f = await setupApplication({ from: club, deliver }, () => clock.now);
  using db = f.sqlite;
  const a = await f.makeCase();
  await a.prepare(email);
  const approved = await a.approve();
  const send = (checksum: string) => a.request("/versand", "POST", { checksum, confirmed: true });
  db.run("DROP TRIGGER application_case_changed");
  db.run("UPDATE akte SET name = 'Umgangener Schreibdienst'");
  expect(await match(await send(approved.checksum), 409)).toMatchObject({
    error: "approval_required",
  });

  const latest = await a.approve();
  db.run(
    `INSERT INTO application_submission (id, akte_id, snapshot_id, way, status, actor_id, actor_name, started_at)
    SELECT 'attempt', akte_id, id, 'email', 'sending', actor_id, actor_name, approved_at
    FROM application_snapshot WHERE checksum = ?`,
    [latest.checksum],
  );
  const resolve = () =>
    a.request("/versand/klaerung", "POST", { attemptId: "attempt", arrived: false });
  // Another instance may still be delivering this one, so nobody can settle it yet.
  expect(await match(await a.request())).toMatchObject({ submission: { status: "sending" } });
  uptime.ms += 60_000;
  // A corrected wall clock says nothing about how long the delivery really takes.
  clock.now += 3_600_000;
  expect(await match(await a.request())).toMatchObject({ submission: { status: "sending" } });
  expect(await match(await resolve(), 409)).toMatchObject({ error: "locked" });
  expect(await match(await send(latest.checksum), 409)).toMatchObject({ error: "locked" });

  uptime.ms += 60_001;
  expect(await match(await a.request())).toMatchObject({ submission: { status: "uncertain" } });
  expect(await match(await send(latest.checksum), 409)).toMatchObject({ error: "locked" });
  expect(await match(await resolve())).toMatchObject({ submission: { status: "failed" } });
});

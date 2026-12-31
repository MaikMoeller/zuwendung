import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { type Delivery, smtpMailer } from "./mail.ts";
import { smtpTestServer } from "./smtp-test.ts";
import {
  costs,
  email,
  match,
  mockUptime,
  png,
  setupApplication,
  timestamp,
} from "./test-fixture.ts";

const club = "verein@example.invalid";
const setup = async () => {
  const smtp = await smtpTestServer();
  const f = await setupApplication(smtpMailer(smtp.url, club));
  const a = await f.makeCase();
  await a.prepare(email);
  const view = await a.approve();
  const send = () => a.request("/versand", "POST", { checksum: view.checksum, confirmed: true });
  return { smtp, f, a, view, send };
};

it("does not send after the club is renamed, even when the old name returns", async () => {
  const { smtp, f, a, send } = await setup();
  using db = f.sqlite;
  try {
    const { name } = db.query<{ name: string }, []>("SELECT name FROM club").get() ?? {};
    db.run("UPDATE club SET name = 'Neuer Testverein'");
    db.run("UPDATE club SET name = ?", [name ?? ""]);
    expect(await match(await a.request())).toMatchObject({ approval: null });
    expect(await match(await send(), 409)).toMatchObject({ error: "approval_required" });
    expect(smtp.recipients).toEqual([]);
  } finally {
    await smtp.close();
  }
});

it("revokes the approval on request and when the approving person is removed", async () => {
  const { smtp, f, a, view, send } = await setup();
  using _db = f.sqlite;
  try {
    await match(await a.request("/freigabe", "DELETE", { checksum: view.checksum }));
    expect(await match(await send(), 409)).toMatchObject({ error: "approval_required" });

    await a.approve();
    const { token } = await match(await f.rawApi("/api/invitations", "POST", {}, f.cookie), 201);
    const member = {
      name: "Testperson Beta",
      email: "beta@example.invalid",
      password: randomBytes(20).toString("base64"),
    };
    await match(await f.rawApi("/api/invitations/accept", "POST", { ...member, token }), 201);
    const signIn = await f.rawApi("/api/auth/sign-in/email", "POST", member);
    const cookie = signIn.headers
      .getSetCookie()
      .map((entry) => entry.split(";")[0])
      .join("; ");
    const { id } = await match(await f.rawApi("/api/session", "GET", undefined, f.cookie));
    const removed = await f.rawApi(`/api/members/${id}`, "DELETE", undefined, cookie);
    expect(removed.status).toBe(204);
    const path = `/api${a.path}`;
    expect(await match(await f.rawApi(path, "GET", undefined, cookie))).toMatchObject({
      approval: null,
    });
    const body = { checksum: view.checksum, confirmed: true };
    await match(await f.rawApi(`${path}/versand`, "POST", body, cookie), 409);
    expect(smtp.recipients).toEqual([]);
  } finally {
    await smtp.close();
  }
});

it("does not reach texts, questions or files of another case", async () => {
  const f = await setupApplication();
  using _db = f.sqlite;
  const [a, b] = [await f.makeCase(), await f.makeCase()];
  await a.prepare();
  await b.prepare();
  await match(await b.request("/fragen", "POST", { version: 4, question: "Test?" }));
  await match(await f.form(`${b.path}/dateien`, "Test.png", png, { version: "5" }), 201);
  const other = await b.view();
  const text = { heading: "Test", instruction: "", text: "Test", limit: null };
  const answer = { version: 4, status: "beantwortet", answer: "Test" };
  const [textId, questionId, fileId] = [
    other.texts[0].id,
    other.questions[0].id,
    other.files[0].id,
  ];
  await match(await a.request("/texte", "PUT", { version: 4, textId, ...text }), 404);
  await match(await a.request(`/texte/${textId}`, "DELETE", { version: 4 }), 404);
  await match(await a.request(`/fragen/${questionId}`, "PUT", answer), 404);
  await match(await a.request(`/dateien/${fileId}`), 404);
  await match(await a.request(`/dateien/${fileId}`, "DELETE", { version: 4 }), 404);
  expect(await b.view()).toEqual(other);
});

it("keeps a delivery that could not be recorded resolvable without sending twice", async () => {
  const { smtp, f, a, send } = await setup();
  using db = f.sqlite;
  try {
    db.run(`CREATE TRIGGER test_failure BEFORE UPDATE OF status ON akte
      BEGIN SELECT RAISE(ABORT, 'test failure'); END`);
    const { submission } = await match(await send());
    expect(submission).toMatchObject({ status: "uncertain", copyStatus: null });
    db.run("DROP TRIGGER test_failure");
    await match(await send(), 409);
    expect(smtp.recipients).toEqual([email.recipient]);
    await match(
      await a.request("/versand/klaerung", "POST", { attemptId: submission.id, arrived: true }),
    );
    expect(await match(await a.request())).toMatchObject({ status: "eingereicht" });
    expect(smtp.recipients).toEqual([email.recipient, club]);
  } finally {
    await smtp.close();
  }
});

it("lets a person resolve a send that never finished, but only after its time limit", async () => {
  const uptime = mockUptime();
  const { smtp, f, a, view, send } = await setup();
  using db = f.sqlite;
  try {
    db.run(
      `INSERT INTO application_submission (id, akte_id, snapshot_id, way, status, actor_id, actor_name, started_at)
      SELECT 'attempt', akte_id, id, 'email', 'sending', actor_id, actor_name, approved_at
      FROM application_snapshot WHERE checksum = ?`,
      [view.checksum],
    );
    const resolve = () =>
      a.request("/versand/klaerung", "POST", { attemptId: "attempt", arrived: false });
    expect(await match(await a.request())).toMatchObject({ submission: { status: "sending" } });
    uptime.ms += 60_000;
    expect(await match(await a.request())).toMatchObject({ submission: { status: "sending" } });
    await match(await resolve(), 409);
    uptime.ms += 61_000;
    expect(await match(await a.request())).toMatchObject({ submission: { status: "uncertain" } });
    await match(await send(), 409);
    await match(await a.request("/kostenplan", "PUT", { version: 4, items: costs }), 409);
    expect(await match(await resolve())).toMatchObject({ submission: { status: "failed" } });
    expect(await match(await send())).toMatchObject({ submission: { status: "sent" } });
  } finally {
    await smtp.close();
  }
});

it("keeps a running delivery locked, however long it takes, and records its result", async () => {
  const clock = { now: timestamp };
  const uptime = mockUptime();
  const started = Promise.withResolvers<void>();
  const answer = Promise.withResolvers<Delivery>();
  const recipients: string[] = [];
  const deliver = ({ to }: { to: string }) => {
    recipients.push(to);
    started.resolve();
    return answer.promise;
  };
  const f = await setupApplication({ from: club, deliver }, () => clock.now);
  using _db = f.sqlite;
  const a = await f.makeCase();
  await a.prepare(email);
  const { checksum } = await a.approve();
  const sending = a.request("/versand", "POST", { checksum, confirmed: true });
  await started.promise;
  clock.now = timestamp + 600_000;
  uptime.ms += 600_000;
  const { submission } = await match(await a.request());
  expect(submission).toMatchObject({ status: "sending" });
  const resolution = { attemptId: submission.id, arrived: false };
  await match(await a.request("/versand/klaerung", "POST", resolution), 409);
  answer.resolve("sent");
  expect(await match(await sending)).toMatchObject({ submission: { status: "sent" } });
  expect(await match(await a.request())).toMatchObject({ status: "eingereicht" });
  expect(recipients).toEqual([email.recipient, club]);
});

it("does not leave the copy open when its result could not be recorded", async () => {
  const { smtp, f, a, send } = await setup();
  using db = f.sqlite;
  try {
    db.run(`CREATE TRIGGER test_failure BEFORE UPDATE OF copy_status ON application_submission
      WHEN OLD.copy_status = 'pending' BEGIN SELECT RAISE(ABORT, 'test failure'); END`);
    const unconfirmed = { submission: { status: "sent", copyStatus: "failed" } };
    expect(await match(await send())).toMatchObject(unconfirmed);
    expect(await match(await a.request())).toMatchObject(unconfirmed);
    expect(smtp.recipients).toEqual([email.recipient, club]);
  } finally {
    await smtp.close();
  }
});

it("does not talk to a mail server that offers no encryption", async () => {
  const smtp = await smtpTestServer();
  try {
    const mailer = smtpMailer(smtp.url.replace("?tls=no", ""), club, {
      connectMs: 500,
      socketMs: 500,
      totalMs: 1500,
    });
    expect(await mailer.deliver({ from: club, to: email.recipient }, Buffer.from("Test"))).toBe(
      "failed",
    );
    expect(smtp.recipients).toEqual([]);
  } finally {
    await smtp.close();
  }
});

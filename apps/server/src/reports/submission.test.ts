import { expect, it } from "vitest";
import { smtpMailer } from "../application/mail.ts";
import { smtpTestServer } from "../application/smtp-test.ts";
import { email, match, mockUptime, png, portal, timestamp } from "../application/test-fixture.ts";
import { booking, csv } from "../payments/test-fixture.ts";
import { notice, otherPng, pngWith, reportFixture } from "./test-fixture.ts";

const club = "verein@example.invalid";
type Fixture = Awaited<ReturnType<typeof reportFixture>>;
const stored = (f: Fixture) => {
  const row = f.sqlite
    .query<{ mime: Buffer; pdf: Buffer; message_id: string }, []>(
      "SELECT mime, pdf, message_id FROM report_snapshot",
    )
    .get();
  if (!row) throw new Error("Expected approved snapshot");
  return row;
};
const attachments = (mime: string) =>
  [
    ...mime.matchAll(
      /Content-Transfer-Encoding: base64\r\nContent-Disposition: attachment[^\r\n]*\r\n\r\n([\s\S]*?)\r\n--/g,
    ),
  ].map((part) => Buffer.from(part[1] ?? "", "base64"));

it("sends exactly the approved bytes with numbered receipts, once on a double click", async () => {
  const smtp = await smtpTestServer();
  try {
    const f = await reportFixture(smtpMailer(smtp.url, club));
    const r = await f.prepare(email);
    await match(await f.attach(r.expenseId, otherPng, "Lieferschein Privatname.png"), 201);
    const view = await r.approve();
    expect(view.files.map(({ name }: { name: string }) => name)).toEqual([
      "Beleg 01.png",
      "Beleg 02.png",
    ]);
    const snapshot = stored(f);
    const pdf = await r.request(`/vorschau/pdf?checksum=${view.checksum}`);
    expect(Buffer.from(await pdf.arrayBuffer()).equals(snapshot.pdf)).toBe(true);
    const send = () => r.request("/versand", "POST", { checksum: view.checksum, confirmed: true });
    const responses = await Promise.all([send(), send()]);
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(smtp.received.map(({ recipient }) => recipient)).toEqual([email.recipient, club]);
    for (const { raw } of smtp.received) expect(raw.equals(snapshot.mime)).toBe(true);
    const mime = Buffer.from(snapshot.mime).toString("utf8");
    expect(mime).not.toContain("Privatname");
    const files = attachments(mime);
    expect(files[0]?.equals(snapshot.pdf)).toBe(true);
    expect(
      files
        .slice(1)
        .map((file) => file.toString("hex"))
        .sort(),
    ).toEqual([png, otherPng].map((file) => file.toString("hex")).sort());

    const [duty] = (await match(await f.api("/akten/a/pflichten"))).obligations;
    expect(duty).toMatchObject({
      fulfilledAt: timestamp,
      fulfilledBy: f.setup.name,
      report: { approved: true, submission: { status: "sent", way: "email" } },
    });
    expect((await match(await f.api("/akten/a"))).entries).toMatchObject([{ doneAt: timestamp }]);
    await match(await f.api(`${r.path}/oeffnen`, "POST", { version: duty.version }), 409);

    await match(await f.api("/akten/a/bescheid", "PUT", { ...notice, version: 1, reference: "X" }));
    await f.ingest(csv(booking(2, "90,00", "Geheime Geberin")), {
      income: [{ number: "2", role: "foerderung", akteId: "a" }],
    });
    const packet = await match(await r.request("/paket"));
    expect(packet).toMatchObject({ checksum: view.checksum, notice: { reference: "TW-1" } });
    expect(await r.read()).toMatchObject({
      notice: { reference: "TW-1" },
      figures: { actualCents: 8000 },
      payments: [{ id: r.expenseId }],
      openPoints: [],
      approval: { checksum: view.checksum },
    });
    const after = await r.request(`/paket/pdf?checksum=${view.checksum}`);
    expect(Buffer.from(await after.arrayBuffer()).equals(snapshot.pdf)).toBe(true);
    expect((await r.read()).submission).toMatchObject({
      status: "sent",
      copyStatus: "sent",
      messageId: snapshot.message_id,
    });
  } finally {
    await smtp.close();
  }
});

it("locks everything while a delivery is unclear and lets a person settle it", async () => {
  const smtp = await smtpTestServer((to) => (to === club ? "accept" : "timeout"));
  try {
    const f = await reportFixture(
      smtpMailer(smtp.url, club, { connectMs: 1000, socketMs: 250, totalMs: 1500 }),
    );
    const r = await f.prepare(email);
    const { checksum } = await r.approve();
    const send = () => r.request("/versand", "POST", { checksum, confirmed: true });
    const { submission } = await match(await send());
    expect(submission).toMatchObject({ status: "uncertain", copyStatus: null });
    await match(await send(), 409);
    await match(await r.request("/weg", "PUT", { version: 3, way: portal }), 409);
    await match(await f.api(`${r.path}/erfuellt`, "POST", { version: 1, note: "Egal" }), 409);
    await match(await f.api(r.path, "DELETE", { version: 1 }), 409);
    // The accounts go on, the packet somebody may already have stays readable.
    await f.ingest(csv(booking(2, "90,00", "Geheime Geberin")), {
      income: [{ number: "2", role: "foerderung", akteId: "a" }],
    });
    expect(await match(await r.request("/paket"))).toMatchObject({ checksum });
    expect(await r.read()).toMatchObject({ approval: { checksum }, openPoints: [] });
    const settle = { attemptId: submission.id, arrived: true };
    await match(await r.request("/versand/klaerung", "POST", settle));
    expect(smtp.recipients).toEqual([email.recipient, club]);
    expect(await r.read()).toMatchObject({
      obligation: { fulfilledAt: timestamp },
      submission: { status: "sent", copyStatus: "sent" },
    });
  } finally {
    await smtp.close();
  }
});

it("asks a person when a delivery was cut off by a restart", async () => {
  const uptime = mockUptime();
  const f = await reportFixture(smtpMailer("smtp://127.0.0.1:1?tls=no", club));
  const r = await f.prepare(email);
  await r.approve();
  f.sqlite.run(
    `INSERT INTO report_submission (id, obligation_id, snapshot_id, actor_id, actor_name, started_at, status, way)
     SELECT 'offen', obligation_id, id, actor_id, actor_name, 1, 'sending', 'email' FROM report_snapshot`,
  );
  const settle = () =>
    r.request("/versand/klaerung", "POST", { attemptId: "offen", arrived: false });
  await match(await settle(), 409);
  uptime.ms += 120_001;
  expect((await match(await settle())).submission).toMatchObject({ status: "failed" });
  expect((await r.read()).obligation.fulfilledAt).toBeNull();
});

it.each([portal, { kind: "post" }] as const)(
  "packs the approved report for $kind and records the submission",
  async (way) => {
    const f = await reportFixture();
    const r = await f.prepare(way);
    const { checksum, files } = await r.approve();
    const packet = await match(await r.request("/paket"));
    expect(packet.pdf.name).toBe("Bericht.pdf");
    const file = await r.request(`/paket/dateien/${files[0].id}?checksum=${checksum}`);
    expect(Buffer.from(await file.arrayBuffer()).equals(png)).toBe(true);
    await match(await r.request("/versand", "POST", { checksum, confirmed: true }), 503);
    const submit = (submittedAt: number) =>
      r.request("/einreichen", "POST", { checksum, submittedAt, reference: "P-1" });
    await match(await submit(timestamp + 1), 400);
    const { submission } = await match(await submit(timestamp - 1));
    expect(submission).toMatchObject({ way: way.kind, status: "sent", reference: "P-1" });
    await match(await submit(timestamp - 1), 409);
    expect((await r.read()).obligation.fulfilledAt).toBe(timestamp);
  },
);

it("blocks an approval above 15 MB until the receipts stay at home", async () => {
  const f = await reportFixture();
  const r = await f.prepare(portal);
  for (const mark of ["a", "b"]) {
    const large = pngWith(Buffer.alloc(8_000_000, mark));
    await match(await f.attach(r.expenseId, large), 201);
  }
  const view = await r.view();
  expect(view.openPoints).toEqual([{ code: "attachments_too_large" }]);
  await match(await r.request("/freigabe", "POST", { checksum: view.checksum }), 409);
  const { obligations } = await match(await f.api("/akten/a/pflichten"));
  const { kind, title, due, source, requirements } = obligations[0];
  const fields = { kind, title, due, source, requirements, includeReceipts: false, version: 1 };
  await match(await f.api(r.path, "PUT", fields));
  expect((await r.approve()).files).toEqual([]);
});

it("rejects a valid writing token on every obligation and report route, even with a session", async () => {
  const f = await reportFixture();
  const { token } = await match(
    await f.api("/zugaenge", "POST", { name: "Testzugang", right: "schreiben" }),
    201,
  );
  const routes = f.app.routes.filter(({ path }) => path.includes("/pflichten"));
  expect(routes).toHaveLength(25);
  for (const { method, path } of routes) {
    const response = await f.app.request(path.replace(/:\w+/g, "a"), {
      method,
      headers: {
        origin: "http://localhost:8210",
        authorization: `Bearer ${token}`,
        cookie: f.cookie,
      },
    });
    expect(response.status, `${method} ${path}`).toBe(401);
  }
});

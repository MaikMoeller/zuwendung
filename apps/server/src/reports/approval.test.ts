import { drizzle } from "drizzle-orm/bun-sqlite";
import { expect, it, vi } from "vitest";
import { smtpMailer } from "../application/mail.ts";
import { email, funding, match, portal } from "../application/test-fixture.ts";
import { booking, csv, receiptList } from "../payments/test-fixture.ts";
import { publicReport } from "./subject.ts";
import { duty, notice, otherPng, reportFixture } from "./test-fixture.ts";

type Prepared = Awaited<ReturnType<Awaited<ReturnType<typeof reportFixture>>["prepare"]>>;
type Fixture = Awaited<ReturnType<typeof reportFixture>>;
type Change = (f: Fixture, r: Prepared) => Promise<unknown>;

const funder = booking(2, "90,00", "Geheime Geberin");
const income = [{ number: "2", role: "foerderung", akteId: "a" }];
const planChange =
  (item: object): Change =>
  async (f) => {
    const { version, items } = await match(await f.api("/akten/a/kostenplan"));
    return match(
      await f.api("/akten/a/kostenplan", "PUT", {
        version,
        items: [{ id: items[0].id, label: items[0].label, plannedCents: 10_000, ...item }],
      }),
    );
  };
const akteChange =
  (fields: object): Change =>
  async (f) => {
    const { row } = await match(await f.api("/akten/a"));
    const data = { ...funding, notes: "", version: row.version, ...fields };
    return match(await f.api("/akten/a", "PUT", data));
  };
const noticeChange =
  (fields: object): Change =>
  async (f) =>
    match(await f.api("/akten/a/bescheid", "PUT", { ...notice, version: 1, ...fields }));
const dutyChange =
  (fields: object): Change =>
  async (f, { path }) =>
    match(await f.api(path, "PUT", { ...duty, version: 1, ...fields }));
const edit =
  (suffix: string, method: string, data: object): Change =>
  (_f, r) =>
    r.edit(suffix, method, data);

const changes: [string, Change][] = [
  [
    "payment amount",
    async (f) => {
      const result = await f.ingest(csv(booking(1, "-85,00"), funder), {
        income,
        confirmed: ["1"],
      });
      expect(result.blocked).toEqual([]);
    },
  ],
  [
    "payee",
    (f) =>
      f.ingest(csv(booking(1, "-80,00", "Gartenbedarf"), funder), { income, confirmed: ["1"] }),
  ],
  ["payment missing from the import", (f) => f.ingest(csv(funder), { income })],
  [
    "refund",
    (f) =>
      f.ingest(csv(booking(1, "-90,00"), funder, booking(3, "5,00")), {
        income: [...income, { number: "3", role: "erstattung", expenseNumber: "1" }],
        confirmed: ["1"],
      }),
  ],
  [
    "money received",
    (f) =>
      f.ingest(csv(booking(1, "-80,00"), booking(2, "95,00", "Geheime Geberin")), {
        income,
        confirmed: ["2"],
      }),
  ],
  ["another receipt", async (f, r) => match(await f.attach(r.expenseId, otherPng), 201)],
  [
    "receipt details",
    async (f, r) => {
      const { receipts } = await match(await f.api(`/zahlungen/ausgaben/${r.expenseId}`));
      const row = `Bon.png;2026-03-01;Bon;Testladen;B-7;80,00;1;ok;;Bon.png;${receipts[0].sha256}`;
      await f.ingest(csv(booking(1, "-80,00"), funder), { income }, receiptList(row));
    },
  ],
  [
    "receipt unlinked",
    async (f, r) => {
      const { payment, receipts } = await match(await f.api(`/zahlungen/ausgaben/${r.expenseId}`));
      const path = `/zahlungen/buchungen/${r.expenseId}/belege/${receipts[0].id}`;
      await match(await f.api(path, "DELETE", { version: payment.version }));
    },
  ],
  ["planned amount", planChange({ plannedCents: 9_000 })],
  ["plan position", planChange({ label: "Saatgut" })],
  [
    "allocation",
    async (f, r) =>
      match(
        await f.api(r.allocation, "PUT", {
          version: 2,
          itemId: r.itemId,
          projectCents: 7000,
          fundedCents: 6000,
        }),
      ),
  ],
  ["proposal", (f, r) => f.propose("a", r.expenseId, r.itemId, 100, 100)],
  ["granted amount", noticeChange({ grantedCents: 9_999 })],
  ["notice date", noticeChange({ date: "2026-01-16" })],
  ["reference", noticeChange({ reference: "TW-2" })],
  ["project start", noticeChange({ periodFrom: "2026-01-02" })],
  ["project end", noticeChange({ periodTo: "2026-12-30" })],
  ["case name", akteChange({ name: "Neue Testwiese" })],
  ["funder", akteChange({ giver: "Stiftung Neuland" })],
  ["obligation title", dutyChange({ title: "Anderer Nachweis" })],
  ["obligation kind", dutyChange({ kind: "abschlussbericht" })],
  ["obligation date", dutyChange({ due: null })],
  ["source in the notice", dutyChange({ source: "Seite 3" })],
  ["required contents", dutyChange({ requirements: "Fotos" })],
  ["receipts attached or not", dutyChange({ includeReceipts: false })],
  [
    "obligation fulfilled another way",
    async (f, { path }) =>
      match(await f.api(`${path}/erfuellt`, "POST", { version: 1, note: "Entfällt" })),
  ],
  ["way", edit("/weg", "PUT", { way: { kind: "post" } })],
  ["period", edit("/zeitraum", "PUT", { from: "2026-02-01", to: null })],
  ["question", edit("/fragen", "POST", { question: "Fehlt etwas?" })],
  [
    "text",
    edit("/texte", "PUT", { heading: "Dank", instruction: "", text: "Danke.", limit: null }),
  ],
];

it.each(changes)("drops the approval when this changes: %s", async (_what, change) => {
  const f = await reportFixture();
  const r = await f.prepare(portal);
  const { checksum } = await r.approve();
  expect((await r.read()).approval).toMatchObject({ checksum });
  await change(f, r);
  expect((await r.read()).approval).toBeNull();
  expect(f.sqlite.query("SELECT approval_id FROM report").get()).toEqual({ approval_id: null });
  await match(await r.request("/einreichen", "POST", { checksum, submittedAt: 1 }), 409);
  await match(await r.request("/paket"), 404);
});

it("does not revive an approval when a change is taken back", async () => {
  const f = await reportFixture();
  const r = await f.prepare(portal);
  await r.approve();
  const changed = await noticeChange({ reference: "TW-2" })(f, r);
  expect(changed).toMatchObject({ approvalRevoked: true });
  await match(await f.api("/akten/a/bescheid", "PUT", { ...notice, version: 2 }));
  expect((await r.read()).approval).toBeNull();
});

it("keeps an approval when nothing it contains changed", async () => {
  const f = await reportFixture();
  const r = await f.prepare(portal);
  const { checksum } = await r.approve();
  await akteChange({ notes: "Intern" })(f, r);
  await f.addDuty({ title: "Andere Pflicht" });
  await f.ingest(csv(booking(1, "-80,00"), funder, booking(9, "-3,00")), { income });
  expect((await r.read()).approval).toMatchObject({ checksum });
});

it("ties the approval of a mail to its sender", async () => {
  const sender = "verein@example.invalid";
  const f = await reportFixture(smtpMailer("smtp://127.0.0.1:1?tls=no", sender));
  const r = await f.prepare(email);
  const { checksum } = await r.approve();
  const db = drizzle(f.sqlite);
  const approvalFor = async (from: string) => {
    const result = await publicReport(db, r.id, from);
    return "error" in result ? result : result.approval;
  };
  expect(await approvalFor(sender)).toMatchObject({ checksum });
  expect(await approvalFor("anders@example.invalid")).toBeNull();
});

it("names every open point, blocks the approval and approves once they are settled", async () => {
  const f = await reportFixture();
  const r = await f.prepare(portal, { due: null });
  await match(
    await f.api("/akten/a/bescheid", "PUT", { ...notice, version: 1, periodTo: "2026-02-01" }),
  );
  await r.edit("/fragen", "POST", { question: "Fehlt etwas?" });
  const view = await r.view();
  const key = `payment:${r.expenseId}`;
  expect(view.openPoints).toEqual([
    { code: "question_open", id: view.questions[0].id },
    { code: "deviation_unexplained", key },
  ]);
  const refused = await match(
    await r.request("/freigabe", "POST", { checksum: view.checksum }),
    409,
  );
  expect(refused).toMatchObject({ error: "open_points", openPoints: view.openPoints });
  await r.edit(`/fragen/${view.questions[0].id}`, "PUT", {
    status: "nicht_noetig",
    answer: "Nein",
  });
  await match(
    await r.request("/erklaerungen", "PUT", { version: 5, key: "grant", text: "Mehr" }),
    404,
  );
  await r.edit("/erklaerungen", "PUT", { key, text: "Lieferung verspätet" });
  const { checksum } = await r.approve();
  await match(await r.request("/freigabe", "DELETE", { checksum }));
  expect((await r.read()).approval).toBeNull();
  await match(await f.api(r.path, "DELETE", { version: 1 }), 409);
});

it("counts only payments in the report period and hints without blocking", async () => {
  const f = await reportFixture();
  const r = await f.prepare(portal);
  const report = await r.read();
  expect(report.figures).toMatchObject({
    grantedCents: 10_000,
    receivedCents: 9000,
    actualCents: 8000,
    fundedCents: 6000,
    otherCents: 2000,
    restCents: 3000,
  });
  expect(report.hints).toEqual([{ code: "not_all_spent" }]);
  await match(
    await r.request("/zeitraum", "PUT", { version: 3, from: "2026-05-01", to: "2026-04-01" }),
    400,
  );
  await r.edit("/zeitraum", "PUT", { from: "2026-04-01", to: null });
  const later = await r.read();
  expect(later.figures).toMatchObject({ receivedCents: 0, actualCents: 0 });
  expect(later.payments).toEqual([]);
  expect(later.openPoints).toEqual([{ code: "allocation_missing" }]);
  await match(await r.request("/zeitraum", "PUT", { version: 3, from: null, to: null }), 409);
});

const refund = [...income, { number: "3", role: "erstattung", expenseNumber: "1" }];

it("drops the approval when invoice and refund change but the paid amount does not", async () => {
  const f = await reportFixture();
  const r = await f.prepare(portal);
  const rows = (paid: string, back: string) =>
    csv(booking(1, paid), funder, booking(3, back, "Testladen"));
  await f.ingest(rows("-90,00", "10,00"), { income: refund, confirmed: ["1"] });
  await r.approve();
  const result = await f.ingest(rows("-95,00", "15,00"), { income: refund, confirmed: ["1", "3"] });
  expect(result).toMatchObject({ blocked: [], approvalRevoked: true });
  expect((await r.read()).payments).toMatchObject([{ amountCents: 9500, paidCents: 8000 }]);
});

it("never approves a file whose bytes differ from its checksum", async () => {
  const f = await reportFixture();
  const r = await f.prepare(portal);
  f.sqlite.run("UPDATE receipt SET content = ?", [otherPng]);
  const logger = vi.spyOn(console, "error").mockImplementation(() => {});
  const { checksum } = await r.view();
  const response = await r.request("/freigabe", "POST", { checksum });
  expect(response.status).toBe(500);
  expect(f.sqlite.query("SELECT id FROM report_snapshot").all()).toEqual([]);
  logger.mockRestore();
});

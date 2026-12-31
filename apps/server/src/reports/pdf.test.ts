import { expect, it } from "vitest";
import { drawnLines } from "../application/test-fixture.ts";
import { sha256 } from "../payments/receipts.ts";
import { booking, csv } from "../payments/test-fixture.ts";
import { notice, reportFixture } from "./test-fixture.ts";

type Report = Awaited<ReturnType<Awaited<ReturnType<typeof reportFixture>>["prepare"]>>;

const pdfOf = async (r: Report) => {
  const { checksum } = await r.view();
  const response = await r.request(`/vorschau/pdf?checksum=${checksum}`);
  expect(response.status).toBe(200);
  return Buffer.from(await response.arrayBuffer());
};

it("renders the same bytes twice with figures, explanations and the receipt list", async () => {
  const f = await reportFixture();
  const r = await f.prepare({ kind: "post" });
  await f.api("/akten/a/bescheid", "PUT", { ...notice, version: 1, periodTo: "2026-02-01" });
  await r.edit("/erklaerungen", "PUT", {
    key: `payment:${r.expenseId}`,
    text: "Lieferung verspätet",
  });
  const pdf = await pdfOf(r);
  expect(sha256(await pdfOf(r))).toBe(sha256(pdf));
  const lines = drawnLines(pdf);
  const text = lines.join("\n");
  for (const part of [
    "Verwendungsnachweis",
    "Aktenzeichen: TW-1",
    "Projektzeitraum: 01.01.2026 bis 01.02.2026",
    "Sachbericht",
    "Die Wiese blüht.",
    "Übrige: Eigen- und Drittmittel",
    "außerhalb des Projektzeitraums",
    "Lieferung verspätet",
    "Beleg 1:",
  ])
    expect(text).toContain(part);
  expect(text).not.toContain("Geheime Geberin");
  expect(text).not.toContain("Kassenbon");
});

it("prints missing data as unclear and never guesses it", async () => {
  const f = await reportFixture();
  const r = await f.prepare({ kind: "post" });
  await f.api("/akten/a/bescheid", "PUT", {
    version: 1,
    grantedCents: null,
    date: null,
    reference: null,
    periodFrom: null,
    periodTo: null,
  });
  const lines = drawnLines(await pdfOf(r));
  expect(lines).toContain("Aktenzeichen: unklar");
  expect(lines).toContain("Bewilligung: unklar, Bescheid vom unklar");
  expect(lines).toContain("Projektzeitraum: unklar");
});

it("blocks the approval while the font lacks a character", async () => {
  const f = await reportFixture();
  const r = await f.prepare({ kind: "post" });
  const [text] = (await r.view()).texts;
  await r.edit("/texte", "PUT", {
    textId: text.id,
    heading: "Sachbericht",
    instruction: "",
    text: "Die Wiese blüht 漢",
    limit: null,
  });
  const view = await r.view();
  expect(view.openPoints).toEqual([{ code: "pdf_unsupported", character: "漢" }]);
  expect((await r.request("/freigabe", "POST", { checksum: view.checksum })).status).toBe(409);
});

it("names a refund next to the payment it lowers", async () => {
  const f = await reportFixture();
  const r = await f.prepare({ kind: "post" });
  await f.ingest(csv(booking(1, "-90,00"), booking(2, "90,00"), booking(3, "10,00")), {
    income: [
      { number: "2", role: "foerderung", akteId: "a" },
      { number: "3", role: "erstattung", expenseNumber: "1" },
    ],
    confirmed: ["1"],
  });
  expect(drawnLines(await pdfOf(r)).join(" ")).toMatch(/90,00.{1,3}abzüglich Erstattung 10,00/);
});

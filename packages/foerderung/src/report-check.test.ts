import { expect, it } from "vitest";
import { maxApplicationBytes } from "./application.ts";
import { type Deviation, type ReportContent, reportFigures } from "./report.ts";
import { currentExplanations, reportHints, reportOpenPoints } from "./report-check.ts";

const content: ReportContent = {
  way: { kind: "post" },
  texts: [{ id: "t", heading: "Verlauf", instruction: "", text: "Gelaufen", limit: null }],
  questions: [],
  period: { from: null, to: null },
  explanations: [],
};
const plan = [{ id: "a", label: "Material", plannedCents: 100 }];
const spent = [{ paymentId: "p", itemId: "a", projectCents: 100, fundedCents: 100 }];
const grant = { grantedCents: 100, receivedCents: 100 };
const payment = { id: "p", documented: true, checked: true, shared: false };
const complete = {
  kind: "verwendungsnachweis" as const,
  content,
  figures: reportFigures(plan, spent, grant),
  payments: [payment],
  lost: [],
  unconfirmed: [],
  deviations: [],
};
const document = { bytes: maxApplicationBytes, unsupported: [] };
const deviations: Deviation[] = [
  { key: "position:a", code: "position_overspent", id: "a" },
  { key: "grant", code: "grant_exceeded", id: null },
];

it("finds nothing open in a complete report at the size limit", () => {
  expect(reportOpenPoints(complete, document)).toEqual([]);
});

it("names every gap in a new report", () => {
  const empty = { ...complete, content: { ...content, way: null, texts: [] }, payments: [] };
  expect(
    reportOpenPoints(
      { ...empty, figures: reportFigures([], [], grant) },
      { bytes: maxApplicationBytes + 1, unsupported: ["\u4e2d"] },
    ),
  ).toEqual([
    { code: "way_missing" },
    { code: "text_missing" },
    { code: "plan_missing" },
    { code: "allocation_missing" },
    { code: "attachments_too_large" },
    { code: "pdf_unsupported", character: "\u4e2d" },
  ]);
});

it("lets only an interim report go without a confirmed allocation", () => {
  const withKind = (kind: "zwischenbericht" | "abschlussbericht" | "sonstiges") =>
    reportOpenPoints({ ...complete, kind, payments: [] }, document);
  expect(withKind("zwischenbericht")).toEqual([]);
  expect(withKind("abschlussbericht")).toEqual([{ code: "allocation_missing" }]);
  expect(withKind("sonstiges")).toEqual([{ code: "allocation_missing" }]);
});

it("names missing receipts, lost bookings and unconfirmed proposals", () => {
  const payments = [{ ...payment, documented: false }];
  expect(
    reportOpenPoints({ ...complete, payments, lost: ["p", "f"], unconfirmed: ["z"] }, document),
  ).toEqual([
    { code: "receipt_missing", id: "p" },
    { code: "payment_missing", id: "p" },
    { code: "payment_missing", id: "f" },
    { code: "allocation_unconfirmed", id: "z" },
  ]);
});

it("blocks until every current deviation has a real explanation", () => {
  const explanations = [
    { key: "position:a", text: "Holz wurde teurer." },
    { key: "grant", text: "  " },
    { key: "position:gone", text: "Nicht mehr aktuell." },
  ];
  expect(
    reportOpenPoints({ ...complete, content: { ...content, explanations }, deviations }, document),
  ).toEqual([{ code: "deviation_unexplained", key: "grant" }]);
  expect(currentExplanations(explanations, deviations)).toEqual([explanations[0]]);
});

it("only hints at unknown facts, unchecked or shared bookings and money left", () => {
  const known = { from: "2026-01-01", to: "2026-12-31" };
  expect(reportHints(known, complete.figures, [payment])).toEqual([]);
  expect(
    reportHints(
      { from: "2026-01-01", to: null },
      reportFigures(plan, spent, { grantedCents: null, receivedCents: 101 }),
      [{ ...payment, checked: false, shared: true }],
    ),
  ).toEqual([
    { code: "period_unknown" },
    { code: "grant_unknown" },
    { code: "payment_unchecked", id: "p" },
    { code: "payment_shared", id: "p" },
    { code: "not_all_spent" },
  ]);
  const underspent = reportFigures(plan, spent, { grantedCents: 101, receivedCents: 100 });
  expect(reportHints(known, underspent, [payment])).toEqual([{ code: "not_all_spent" }]);
});

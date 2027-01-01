import type {
  ReportHint,
  ReportOpenPoint,
} from "../../../../packages/foerderung/src/report-check.ts";
import { m } from "../paraglide/messages.js";
import { paymentName } from "./figures.tsx";
import type { Figures, ReportData, ReportPaymentRow } from "./types.ts";

type Named = { figures: Figures; payments: ReportPaymentRow[] };

const payment = (id: string, view: Named) => {
  const found = view.payments.find((entry) => entry.id === id);
  return found ? paymentName(found) : m.payment_unnamed();
};

/** What a deviation is about, from its key. */
export const deviationName = (key: string, view: Named) => {
  const [kind, id = ""] = key.split(":");
  if (kind === "position")
    return m.deviation_position({
      name: view.figures.positions.find((item) => item.id === id)?.label ?? "",
    });
  if (kind === "payment") return m.deviation_period({ name: payment(id, view) });
  return m.deviation_grant();
};

type Point = { href: string; label: string };
type Code<C> = Extract<ReportOpenPoint, { code: C }>;
type Describers = {
  [C in ReportOpenPoint["code"]]: (point: Code<C>, report: ReportData) => Point;
};

const textName = (id: string, report: ReportData) =>
  report.texts.find((entry) => entry.id === id)?.heading ?? "";
const caseHref = "#zahlen";

const describers = {
  way_missing: () => ({ href: "#weg", label: m.point_way_missing() }),
  way_incomplete: () => ({ href: "#weg", label: m.point_way_incomplete() }),
  text_missing: () => ({ href: "#texte", label: m.report_point_text_missing() }),
  text_empty: ({ id }, report) => ({
    href: `#text-${id}`,
    label: m.point_text_empty({ name: textName(id, report) }),
  }),
  text_too_long: ({ id }, report) => ({
    href: `#text-${id}`,
    label: m.point_text_long({ name: textName(id, report) }),
  }),
  question_open: ({ id }, report) => ({
    href: `#question-${id}`,
    label: m.point_question({
      question: report.questions.find((entry) => entry.id === id)?.question ?? "",
    }),
  }),
  attachments_too_large: () => ({ href: "#vorschau", label: m.attachments_too_large() }),
  // Only applications have these two.
  cost_missing: () => ({ href: caseHref, label: m.point_plan_missing() }),
  cost_unbalanced: () => ({ href: caseHref, label: m.point_plan_missing() }),
  pdf_unsupported: ({ character }) => ({
    href: "#texte",
    label: m.point_character({ character }),
  }),
  plan_missing: () => ({ href: caseHref, label: m.point_plan_missing() }),
  allocation_missing: () => ({ href: caseHref, label: m.point_allocation_missing() }),
  receipt_missing: ({ id }, report) => ({
    href: caseHref,
    label: m.point_receipt_missing({ name: payment(id, report) }),
  }),
  payment_missing: ({ id }, report) => ({
    href: caseHref,
    label: m.point_payment_missing({ name: payment(id, report) }),
  }),
  allocation_unconfirmed: () => ({ href: caseHref, label: m.point_allocation_unconfirmed() }),
  deviation_unexplained: ({ key }, report) => ({
    href: `#deviation-${key}`,
    label: m.point_deviation({ name: deviationName(key, report) }),
  }),
} satisfies Describers;

export const describePoint = (point: ReportOpenPoint, report: ReportData): Point =>
  (describers[point.code] as (point: ReportOpenPoint, report: ReportData) => Point)(point, report);

export const describeHint = (hint: ReportHint, report: ReportData) => {
  switch (hint.code) {
    case "period_unknown":
      return m.hint_period_unknown();
    case "grant_unknown":
      return m.hint_grant_unknown();
    case "not_all_spent":
      return m.hint_not_all_spent();
    case "payment_unchecked":
      return m.hint_payment_unchecked({ name: payment(hint.id, report) });
    case "payment_shared":
      return m.hint_payment_shared({ name: payment(hint.id, report) });
  }
};

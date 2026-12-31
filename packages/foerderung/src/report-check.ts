import {
  contentPoints,
  type DocumentState,
  documentPoints,
  type OpenPoint,
} from "./application.ts";
import type {
  Deviation,
  obligationKinds,
  ReportContent,
  ReportPayment,
  reportFigures,
} from "./report.ts";

export type ReportOpenPoint =
  | OpenPoint
  | { code: "plan_missing" | "allocation_missing" }
  | { code: "receipt_missing" | "payment_missing" | "allocation_unconfirmed"; id: string }
  | { code: "deviation_unexplained"; key: string };

export type ReportHint =
  | { code: "period_unknown" | "grant_unknown" | "not_all_spent" }
  | { code: "payment_unchecked" | "payment_shared"; id: string };

type Figures = ReturnType<typeof reportFigures>;

/** Explanations of deviations that no longer exist are left out, blank ones do not count. */
export const currentExplanations = (
  explanations: ReportContent["explanations"],
  deviations: Deviation[],
) =>
  deviations.flatMap(({ key }) =>
    explanations.filter((entry) => entry.key === key && entry.text.trim()),
  );

/** Everything that blocks the approval. Payments are those with a confirmed allocation. */
export const reportOpenPoints = (
  report: {
    kind: (typeof obligationKinds)[number];
    content: ReportContent;
    figures: Figures;
    payments: Pick<ReportPayment, "id" | "documented">[];
    /** Ids of bookings behind the figures that the latest import no longer had. */
    lost: string[];
    /** Ids of allocations in the period that nobody has confirmed. */
    unconfirmed: string[];
    deviations: Deviation[];
  },
  document: DocumentState,
): ReportOpenPoint[] => {
  const { kind, content, figures, payments, lost, unconfirmed, deviations } = report;
  const explained = new Set(
    currentExplanations(content.explanations, deviations).map(({ key }) => key),
  );
  return [
    ...contentPoints(content),
    ...(figures.positions.length ? [] : [{ code: "plan_missing" as const }]),
    ...(payments.length || kind === "zwischenbericht"
      ? []
      : [{ code: "allocation_missing" as const }]),
    ...payments.flatMap(({ id, documented }) =>
      documented ? [] : [{ code: "receipt_missing" as const, id }],
    ),
    ...lost.map((id) => ({ code: "payment_missing" as const, id })),
    ...unconfirmed.map((id) => ({ code: "allocation_unconfirmed" as const, id })),
    ...deviations.flatMap(({ key }) =>
      explained.has(key) ? [] : [{ code: "deviation_unexplained" as const, key }],
    ),
    ...documentPoints(document),
  ];
};

/** Worth a look, but the person decides. */
export const reportHints = (
  period: ReportContent["period"],
  figures: Figures,
  payments: (Pick<ReportPayment, "id" | "checked"> & { shared: boolean })[],
): ReportHint[] => {
  const { grantedCents, fundedCents, restCents } = figures;
  const unspent = grantedCents === null ? restCents > 0 : fundedCents < grantedCents;
  return [
    ...(period.from === null || period.to === null ? [{ code: "period_unknown" as const }] : []),
    ...(grantedCents === null ? [{ code: "grant_unknown" as const }] : []),
    ...payments.flatMap(({ id, checked, shared }) => [
      ...(checked ? [] : [{ code: "payment_unchecked" as const, id }]),
      ...(shared ? [{ code: "payment_shared" as const, id }] : []),
    ]),
    ...(unspent ? [{ code: "not_all_spent" as const }] : []),
  ];
};

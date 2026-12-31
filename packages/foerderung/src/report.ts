import type { Application } from "./application.ts";

export const obligationKinds = [
  "zwischenbericht",
  "abschlussbericht",
  "verwendungsnachweis",
  "sonstiges",
] as const;

export type ReportContent = Pick<Application, "way" | "texts" | "questions"> & {
  /** Only payments in this period count. An open end stays open. */
  period: { from: string | null; to: string | null };
  /** Keyed by deviation, see deviationsFor. */
  explanations: { key: string; text: string }[];
};

export type ReportPayment = {
  id: string;
  date: string;
  /** What was paid minus linked refunds. */
  paidCents: number;
  documented: boolean;
  missing: boolean;
  checked: boolean;
};
export type ReportAllocation = {
  paymentId: string;
  itemId: string;
  projectCents: number;
  fundedCents: number;
};
export type PlanItem = { id: string; label: string; plannedCents: number };
type Period = { from: string | null; to: string | null };

export const inPeriod = (date: string, { from, to }: Period) =>
  (from === null || date >= from) && (to === null || date <= to);

const sum = <T>(rows: T[], value: (row: T) => number) =>
  rows.reduce((total, row) => total + value(row), 0);

/** Plan and actual per position. Allocations must already be confirmed and in the report period. */
export const reportFigures = (
  items: PlanItem[],
  allocations: ReportAllocation[],
  grant: { grantedCents: number | null; receivedCents: number },
) => {
  const positions = items.map((item) => {
    const rows = allocations.filter((row) => row.itemId === item.id);
    const actualCents = sum(rows, (row) => row.projectCents);
    const fundedCents = sum(rows, (row) => row.fundedCents);
    return { ...item, actualCents, fundedCents, otherCents: actualCents - fundedCents };
  });
  const fundedCents = sum(positions, (item) => item.fundedCents);
  return {
    positions,
    plannedCents: sum(positions, (item) => item.plannedCents),
    actualCents: sum(positions, (item) => item.actualCents),
    fundedCents,
    otherCents: sum(positions, (item) => item.otherCents),
    ...grant,
    /** Received but not spent. Negative while the club is still waiting for money. */
    restCents: grant.receivedCents - fundedCents,
  };
};

export type Deviation = {
  key: string;
  code: "position_overspent" | "outside_period" | "grant_exceeded";
  id: string | null;
};

/** What differs from the notice. An unknown period or grant is no deviation. */
export const deviationsFor = (
  figures: ReturnType<typeof reportFigures>,
  payments: Pick<ReportPayment, "id" | "date">[],
  period: Period,
): Deviation[] => [
  ...figures.positions
    .filter((item) => item.actualCents > item.plannedCents)
    .map(({ id }) => ({ key: `position:${id}`, code: "position_overspent" as const, id })),
  ...payments
    .filter(({ date }) => !inPeriod(date, period))
    .map(({ id }) => ({ key: `payment:${id}`, code: "outside_period" as const, id })),
  ...(figures.grantedCents !== null && figures.fundedCents > figures.grantedCents
    ? [{ key: "grant", code: "grant_exceeded" as const, id: null }]
    : []),
];

import type { obligationKinds } from "../../../../packages/foerderung/src/report.ts";
import type { Expense, Payment } from "../payments/types.ts";

export type ObligationKind = (typeof obligationKinds)[number];
export type Obligation = {
  id: string;
  kind: ObligationKind;
  title: string;
  due: string | null;
  source: string;
  requirements: string;
  includeReceipts: boolean;
  version: number;
  fulfilledAt: number | null;
  fulfilledBy: string | null;
  fulfilledNote: string | null;
  report: {
    approved: boolean;
    submission: { status: "sending" | "failed" | "uncertain" | "sent" } | null;
  };
};
export type PlanItem = {
  id: string;
  label: string;
  plannedCents: number;
  projectCents: number;
  fundedCents: number;
};
export type Plan = { version: number; items: PlanItem[]; funding: Payment[] };
export type Allocation = {
  id: string;
  paymentId: string;
  itemId: string;
  projectCents: number;
  fundedCents: number;
  note: string;
  state: "vorschlag" | "bestaetigt";
  version: number;
  accessName: string | null;
};
/** What a case has after it was approved. */
export type Granted = {
  obligations: Obligation[];
  plan: Plan;
  allocations: Allocation[];
  expenses: Expense[];
};

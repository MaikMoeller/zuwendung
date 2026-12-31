import type { ReportContent, reportFigures } from "../../../../packages/foerderung/src/report.ts";
import type {
  ReportHint,
  ReportOpenPoint,
} from "../../../../packages/foerderung/src/report-check.ts";
import type { Approval, CopyText, FileInfo, Submission } from "../antrag/types.ts";
import type { ObligationKind } from "../granted/types.ts";

export type Figures = ReturnType<typeof reportFigures>;
export type ReportPaymentRow = {
  id: string;
  year: number;
  number: string;
  date: string;
  name: string;
  purpose: string;
  paidCents: number;
  projectCents: number;
  fundedCents: number;
  noReceiptReason: string | null;
  documented: boolean;
};
export type ReceiptRow = {
  position: number;
  paymentIds: string[];
  reason: string | null;
  receipt: {
    id: string;
    date: string | null;
    kind: string | null;
    issuer: string | null;
    number: string | null;
    amountCents: number | null;
  } | null;
};
export type Deviation = { key: string; code: string; id: string | null };

type Common = Pick<ReportContent, "way" | "questions" | "period" | "explanations"> & {
  version: number;
  club: string | null;
  name: string;
  giver: string | null;
  texts: (CopyText & { instruction: string; limit: number | null })[];
  notice: {
    grantedCents: number | null;
    date: string | null;
    reference: string | null;
    periodFrom: string | null;
    periodTo: string | null;
  };
  figures: Figures;
  payments: ReportPaymentRow[];
  receiptList: ReceiptRow[];
  deviations: Deviation[];
  from: string | null;
  files: FileInfo[];
  openPoints: ReportOpenPoint[];
  hints: ReportHint[];
};
type Duty = {
  id: string;
  kind: ObligationKind;
  title: string;
  due: string | null;
  source: string;
  requirements: string;
  includeReceipts: boolean;
};

export type ReportData = Common & {
  obligation: Duty & { fulfilledAt: number | null };
  approval: Approval | null;
  submission: Submission | null;
  mailEnabled: boolean;
};
export type ReportView = Common & {
  obligation: Duty;
  pdf: { name: string; size: number } | null;
  checksum: string;
};
export type ReportPacket = ReportView & { approval: Approval };
export type ReportPageData = {
  report: ReportData;
  preview: ReportView | null;
  packet: ReportPacket | null;
};

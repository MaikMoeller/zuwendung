import type {
  Application,
  ApplicationText,
  OpenPoint,
} from "../../../../packages/foerderung/src/application.ts";
import type { CaseStatus } from "../funding.ts";

export type { Application, ApplicationText, OpenPoint };

export type FileInfo = {
  id: string;
  name: string;
  type: string;
  size: number;
  validUntil: string | null;
};
export type Totals = { expenses: string; income: string; balanced: boolean };
export type Approval = {
  id: string;
  actorName: string;
  approvedAt: number;
  checksum: string;
};
export type Submission = {
  id: string;
  snapshotId: string;
  /** Set when a person settled an unclear delivery */
  resolvedBy: string | null;
  way: "email" | "portal" | "post";
  status: "sending" | "failed" | "uncertain" | "sent";
  actorName: string;
  startedAt: number;
  submittedAt: number | null;
  reference: string | null;
  copyStatus: "pending" | "sent" | "failed" | null;
  messageId?: string | null;
};
export type Hint = { code: "deadline_expired" } | { code: "document_expired"; id: string };

type Content = Omit<Application, "texts"> & {
  texts: (ApplicationText & { characters: number })[];
  totals: Totals;
  files: FileInfo[];
  version: number;
};
export type Draft = Content & {
  status: CaseStatus;
  hints: Hint[];
  approval: Approval | null;
  submission: Submission | null;
  mailEnabled: boolean;
};
export type Preview = Content & {
  club: string | null;
  name: string;
  giver: string | null;
  deadline: string | null;
  from: string | null;
  pdf: { name: string; size: number } | null;
  checksum: string;
  openPoints: OpenPoint[];
};
export type Packet = Preview & { approval: Approval };

/** What an approval refers to. */
export type Sealed = { checksum: string; openPoints: unknown[] };
export type ContentsProps<V> = { view: V; pdfHref: string; fileHref: (id: string) => string };
/** What sending needs to know about the thing that goes out. */
export type Delivery = Pick<Draft, "mailEnabled" | "way" | "approval" | "submission">;
export type CopyText = { id: string; heading: string; text: string; characters: number };

export type ApplicationData = {
  name: string;
  draft: Draft;
  preview: Preview | null;
  packet: Packet | null;
  library: FileInfo[];
};

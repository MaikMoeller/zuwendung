import type { CaseFit, ExpectedDuty } from "../fit/types.ts";
import type { Case, History } from "../funding.ts";
import type { Granted } from "../granted/types.ts";
import type { ApplicationState } from "../next-step.ts";

export type Person = { id: string; name: string };
export type EntryKind = "frist" | "aufgabe";
export type Entry = {
  id: string;
  akteId: string;
  kind: EntryKind;
  title: string;
  due: string | null;
  note: string;
  assignee: Person | null;
  doneAt: number | null;
  doneBy: string | null;
  version: number;
  /** Set if an obligation leads this deadline. */
  obligationId?: string;
};
export type Notice = {
  version: number;
  grantedCents: number | null;
  date: string | null;
  reference: string | null;
  periodFrom: string | null;
  periodTo: string | null;
  file: { name: string; type: string; size: number } | null;
};
export type CaseData = {
  row: Case;
  today: string;
  history: History[];
  entries: Entry[];
  assignee: Person | null;
  people: Person[];
  /** Only set for approved and closed cases. */
  notice: Notice | null;
  granted: Granted | null;
  fit: CaseFit;
  /** Expected duties of the programme, only loaded for approved and closed cases. */
  expected: ExpectedDuty[];
  /** Only loaded for drafts that are sent with the app, null if it is not known. */
  application: ApplicationState | null;
};

export type Row = {
  id: string;
  akteId: string;
  akteName: string;
  kind: "antragsfrist" | EntryKind;
  /** Null for the deadline of the application. */
  title: string | null;
  due: string | null;
  assignee: Person | null;
};
export type Health = "off" | "ok" | "problem";
export type Mail = {
  id: string;
  kind: "morgen" | "woche";
  status: "failed" | "uncertain";
  subject: string;
  body: string;
  createdAt: number;
};
export type Status = {
  mail: Health;
  lastSentAt: number | null;
  calendar: Health;
  mails: Mail[];
};
export type Schedule = { today: string; people: Person[]; rows: Row[]; status: Status };

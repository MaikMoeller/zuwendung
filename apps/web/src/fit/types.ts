import type { deadlineStates } from "../../../../packages/foerderung/src/fields.ts";
import type {
  ConditionKind,
  DeadlineRule,
  IdeaField,
  ProposalState,
  Rating,
  RequiredDocumentState,
} from "../../../../packages/foerderung/src/fit.ts";
import type { CaseStatus } from "../funding.ts";
import type { ObligationKind } from "../granted/types.ts";

export type Priority = "hoch" | "mittel" | "niedrig";
export type Counts = { erfuellt: number; unklar: number; ausschluss: number; vorschlaege: number };
export type PriorityEntry = {
  id: string;
  priority: Priority;
  reason: string;
  authorName: string;
  accessName: string | null;
  setAt: number;
  version: number;
};
export type Summary = {
  priority: PriorityEntry | null;
  priorityProposal: PriorityEntry | null;
  counts: Counts;
  ideas: { id: string; title: string; counts: Counts }[];
};
export type Assessment = {
  id: string;
  ideaId: string | null;
  rating: Rating;
  reason: string;
  state: ProposalState;
  authorName: string;
  accessName: string | null;
  assessedAt: number;
  version: number;
  changedSince: boolean;
};
export type Condition = {
  id: string;
  kind: ConditionKind;
  text: string;
  source: string;
  state: ProposalState;
  accessName: string | null;
  version: number;
  contentVersion: number;
  assessments: Assessment[];
};
export type RequiredDocument = {
  id: string;
  name: string;
  source: string;
  fileId: string | null;
  fileName: string | null;
  validUntil: string | null;
  status: RequiredDocumentState;
  version: number;
};
export type Duty = {
  id: string;
  kind: ObligationKind;
  title: string;
  timing: string;
  source: string;
  requirements: string;
  includeReceipts: boolean;
  state: ProposalState;
  accessName: string | null;
  version: number;
};
export type Fit = Omit<Summary, "ideas"> & {
  profileVersion: number;
  ideas: (Summary["ideas"][number] & { subjectVersion: number })[];
  today: string;
  nextDeadlineUnconfirmed: boolean;
  conditions: Condition[];
  documents: RequiredDocument[];
  obligations: Duty[];
};
export type KeyData = {
  fundingType: string | null;
  fundingRate: number | null;
  ownShare: string | null;
  eligibleCosts: string | null;
  earlyStart: "ja" | "nein" | null;
  reportingDuties: string | null;
  effort: number | null;
  deadlineRule: DeadlineRule | null;
  deadlineFrom: string | null;
  /** Null or false: nobody has named the date as a fixed one. */
  deadlineFixed?: boolean | null;
};
export type Idea = {
  id: string;
  title: string;
  problem: string;
  goal: string;
  audience: string;
  measures: string;
  location: string;
  period: string;
  purposes: string;
  totalCostCents: number | null;
  fundingNeedCents: number | null;
  released: Partial<Record<IdeaField, boolean>>;
  version: number;
  archivedAt: number | null;
};
export type CaseSummary = {
  id: string;
  name: string;
  status: CaseStatus;
  ideaId: string | null;
  deadlineState: (typeof deadlineStates)[number];
  deadline: string | null;
};
/** How a case fits its programme, read only. */
export type CaseFit = {
  today: string;
  trefferId: string | null;
  idea: Idea | null;
  counts: Counts | null;
  conditions: Condition[];
  documents: RequiredDocument[];
};
/** An expected duty of the programme and what was decided about it in one case. */
export type ExpectedDuty = Duty & {
  match: {
    decision: "uebernommen" | "geaendert" | "verworfen";
    /** The expected duty was edited after this decision. */
    changedSince: boolean;
    reason: string | null;
    decidedBy: string;
    decidedAt: number;
  } | null;
};

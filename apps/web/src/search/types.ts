import type {
  ChangeGroup,
  Rhythm,
  SourceResult,
} from "../../../../packages/foerderung/src/search.ts";
import type { CaseStatus, Fields, LeadStatus } from "../funding.ts";

export type Source = {
  id: string;
  url: string;
  giverId: string | null;
  rhythm: Rhythm;
  checkedOn: string | null;
  nextCheckOn: string | null;
  lastResult: SourceResult | null;
  failures: number;
  version: number;
  programs: { id: string; name: string; status: LeadStatus }[];
  due: boolean;
  manualDue: boolean;
  manualOnly: boolean;
  giverName?: string | null;
};
type CaseLink = { id: string; name: string; status: CaseStatus };
export type ChangeCase = CaseLink & Pick<Fields, "deadline" | "deadlineState">;
export type Change = {
  id: string;
  version: number;
  trefferId: string;
  trefferName: string;
  group: ChangeGroup;
  conditionKind: "verein" | "projekt" | null;
  old: Record<string, unknown>;
  new: Record<string, unknown>;
  passage: string;
  sourceUrl: string;
  checkedAt: string;
  outdated: boolean;
  cases: ChangeCase[];
};
export type Experience = {
  cases: CaseLink[];
  rejected: { id: string; name: string; reason: string | null }[];
};
export type Run = {
  id: number;
  finishedAt: number;
  accessName: string;
  parts: string[];
  numbers: { newPrograms: number; changes: number; sources: number; ratings: number };
  remark: string;
};
export type SearchData = {
  today: string;
  paused: boolean;
  version: number;
  overdue: boolean;
  lastRun: Run | null;
  changes: Change[];
  sources: Source[];
  runs: Run[];
};

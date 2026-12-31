import { get } from "../fit/load.ts";
import type { Idea } from "../fit/types.ts";
import type { CaseStatus, History, LeadStatus, RecordSummary } from "../funding.ts";

export type IdeaRecord = {
  idea: Idea;
  programs: { id: string; name: string; giver: string | null; status: LeadStatus }[];
  akten: { id: string; name: string; status: CaseStatus }[];
  history: History[];
};

export const loadIdea = async (id: string) => {
  const [record, leads] = await Promise.all([
    get<IdeaRecord>(`/ideen/${encodeURIComponent(id)}`),
    get<{ rows: RecordSummary[] }>("/treffer?status=all"),
  ]);
  return { ...record, leads: leads.rows };
};
export type IdeaData = Awaited<ReturnType<typeof loadIdea>>;

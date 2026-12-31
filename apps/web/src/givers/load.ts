import { get } from "../fit/load.ts";
import type { CaseStatus, History, LeadStatus } from "../funding.ts";

export type GiverRow = { id: string; name: string; version: number; overdue: boolean };
export type Giver = {
  id: string;
  name: string;
  focus: string;
  region: string;
  sources: { url: string; checkedOn: string | null; nextCheckOn: string | null }[];
  persons: { name: string; role: string; email: string; phone: string }[];
  contacts: { date: string; who: string; what: string }[];
  version: number;
};
export type GiverRecord = {
  giver: Giver;
  aliases: string[];
  overdue: boolean;
  programs: { id: string; name: string; status: LeadStatus }[];
  akten: { id: string; name: string; status: CaseStatus }[];
  grantedCents: number;
  grantsUnknown: number;
  openObligations: { id: string; title: string; due: string | null; akteId: string }[];
  history: History[];
};

export const listGivers = async () => (await get<{ rows: GiverRow[] }>("/foerdergeber")).rows;

export const loadGiver = async (id: string) => {
  const [record, rows] = await Promise.all([
    get<GiverRecord>(`/foerdergeber/${encodeURIComponent(id)}`),
    listGivers(),
  ]);
  return { ...record, others: rows.filter((row) => row.id !== id) };
};
export type GiverData = Awaited<ReturnType<typeof loadGiver>>;

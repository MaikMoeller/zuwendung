import { notFound } from "@tanstack/solid-router";
import type { FileInfo } from "../antrag/types.ts";
import { api } from "../api.ts";
import type { History, Lead } from "../funding.ts";
import type { Change, Experience } from "../search/types.ts";
import type { CaseSummary, Fit, Idea, KeyData } from "./types.ts";

/** A missing record shows the not-found page, anything else is a failed load. */
export const get = async <T>(path: string): Promise<T> => {
  const result = await api<T>(path);
  if (result.ok) return result.data;
  if (result.status === 404) throw notFound();
  throw new Error("Page unavailable");
};

export const loadProgram = async (id: string) => {
  const base = `/treffer/${encodeURIComponent(id)}`;
  const [record, fit, ideas, library] = await Promise.all([
    get<{
      row: Lead & KeyData;
      today: string;
      akten: CaseSummary[];
      history: History[];
      changes: Change[];
      experience: Experience;
    }>(base),
    get<Fit>(`${base}/passung`),
    get<{ rows: Idea[] }>("/ideen"),
    get<{ files: FileInfo[] }>("/vereinsunterlagen"),
  ]);
  return { ...record, fit, ideas: ideas.rows, files: library.files };
};
export type ProgramData = Awaited<ReturnType<typeof loadProgram>>;

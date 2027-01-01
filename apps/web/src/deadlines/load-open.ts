import { api } from "../api.ts";
import { loadSchedule } from "./load-schedule.ts";
import { type Detail, unchanged } from "./model.ts";
import type { CaseData, Row } from "./types.ts";

/**
 * Version and obligation of the shown entries, which only their cases know. A case that fails to
 * load leaves its entries out: they stay visible, with an unknown origin and nothing to tick off, and
 * the page says so.
 */
const loadDetails = async (rows: Row[]) => {
  const entries = rows.filter(({ kind }) => kind !== "antragsfrist");
  const cases = [...new Set(entries.map((row) => row.akteId))];
  const results = await Promise.all(
    cases.map((id) => api<Pick<CaseData, "row" | "entries">>(`/akten/${encodeURIComponent(id)}`)),
  );
  const loaded = new Set(cases.filter((_, index) => results[index]?.ok));
  const details = new Map<string, Detail>(
    results.flatMap((result) =>
      // Nothing in a discarded case can be ticked off.
      result.ok && result.data.row.status !== "verworfen"
        ? result.data.entries.map((entry) => [entry.id, entry] as const)
        : [],
    ),
  );
  const outdated = entries.some((row) => {
    const detail = details.get(row.id);
    return loaded.has(row.akteId) && !(detail && unchanged(row, detail));
  });
  return { details, outdated, incomplete: loaded.size < cases.length };
};

export type Problem = "outdated" | "incomplete";

/**
 * Open entries with their details. List and cases are separate requests, so someone may complete an
 * entry in between. Then everything is loaded once more, and if that differs again, the page says so.
 */
export const loadOpen = async (select: (rows: Row[]) => Row[]) => {
  const load = async () => {
    const schedule = await loadSchedule();
    const open = select(schedule.rows);
    return { schedule, open, ...(await loadDetails(open)) };
  };
  const first = await load();
  const { schedule, open, details, outdated, incomplete } = first.outdated ? await load() : first;
  const problems: Problem[] = [];
  if (outdated) problems.push("outdated");
  if (incomplete) problems.push("incomplete");
  return { schedule, open, details, problems };
};

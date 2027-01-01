import { api } from "../api.ts";
import type { Detail } from "./model.ts";
import type { CaseData, Row } from "./types.ts";

/**
 * Version and obligation of the shown entries, which only their cases know. A case that fails to
 * load leaves its entries out: they stay visible, with an unknown origin and nothing to tick off, and
 * the page says so.
 */
export const loadDetails = async (rows: Row[]) => {
  const cases = new Set(
    rows.filter(({ kind }) => kind !== "antragsfrist").map((row) => row.akteId),
  );
  const results = await Promise.all(
    [...cases].map((id) => api<Pick<CaseData, "entries">>(`/akten/${encodeURIComponent(id)}`)),
  );
  const details = new Map<string, Detail>(
    results.flatMap((result) =>
      result.ok ? result.data.entries.map((entry) => [entry.id, entry] as const) : [],
    ),
  );
  return { details, incomplete: results.some((result) => !result.ok) };
};

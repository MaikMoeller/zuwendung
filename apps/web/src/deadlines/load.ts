import { notFound } from "@tanstack/solid-router";
import type { Draft, Preview } from "../antrag/types.ts";
import { api } from "../api.ts";
import { get } from "../fit/load.ts";
import type { CaseFit, ExpectedDuty } from "../fit/types.ts";
import { loadGranted } from "../granted/load.ts";
import type { ApplicationState } from "../next-step.ts";
import type { CaseData } from "./types.ts";

type Loaded = Omit<CaseData, "granted" | "fit" | "expected" | "application">;

/** Only says what to do next, so the case is shown even if this cannot be loaded. */
const loadApplicationState = async (base: string): Promise<ApplicationState | null> => {
  const draft = await api<Draft>(`${base}/antrag`);
  if (!draft.ok) return null;
  const { status, approval, submission } = draft.data;
  const attempt = submission?.status ?? null;
  const state = { openPoints: null, approved: approval !== null, submission: attempt };
  if (status !== "entwurf" || attempt === "sending" || attempt === "uncertain") return state;
  const preview = await api<Preview>(`${base}/antrag/vorschau`);
  // Someone may have changed the draft in between, then the number is not known.
  return preview.ok && preview.data.version === draft.data.version
    ? { ...state, openPoints: preview.data.openPoints.length }
    : state;
};

export const loadCase = async (id: string): Promise<CaseData> => {
  const base = `/akten/${encodeURIComponent(id)}`;
  const result = await api<Loaded>(base);
  if (result.ok) {
    // Only approved and closed cases have obligations, a plan and allocations.
    const approved = Boolean(result.data.notice);
    const { status, external } = result.data.row;
    const [granted, fit, expected, application] = await Promise.all([
      approved ? loadGranted(base) : null,
      get<CaseFit>(`${base}/passung`),
      approved ? get<{ rows: ExpectedDuty[] }>(`${base}/erwartete-pflichten`) : null,
      status === "entwurf" && !external ? loadApplicationState(base) : null,
    ]);
    return { ...result.data, granted, fit, expected: expected?.rows ?? [], application };
  }
  if (result.status === 404) throw notFound();
  throw new Error("Case unavailable");
};

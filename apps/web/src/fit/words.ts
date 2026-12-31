import type {
  ConditionKind,
  Rating,
  RequiredDocumentState,
} from "../../../../packages/foerderung/src/fit.ts";
import { m } from "../paraglide/messages.js";
import type { Priority } from "./types.ts";

export const ratingLabels: Record<Rating, () => string> = {
  erfuellt: m.rating_met,
  unklar: m.unknown,
  nicht_erfuellt: m.rating_unmet,
};
export const priorityLabels: Record<Priority, () => string> = {
  hoch: m.priority_high,
  mittel: m.priority_medium,
  niedrig: m.priority_low,
};
export const kindLabels: Record<ConditionKind, () => string> = {
  verein: m.condition_club,
  projekt: m.condition_project,
};
export const documentLabels: Record<RequiredDocumentState, () => string> = {
  vorhanden: m.document_present,
  fehlt: m.document_missing,
  abgelaufen: m.document_expired,
  laeuft_vor_frist_ab: m.document_expires_early,
  gueltigkeit_unklar: m.document_validity_unknown,
};

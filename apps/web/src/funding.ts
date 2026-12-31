import type {
  amountStates,
  deadlineStates,
  kinds,
} from "../../../packages/foerderung/src/fields.ts";
import type { akteStatuses, trefferStatuses } from "../../../packages/foerderung/src/status.ts";
import { api } from "./api.ts";
import type { Summary } from "./fit/types.ts";
import { m } from "./paraglide/messages.js";
import { getLocale } from "./paraglide/runtime.js";

export type LeadStatus = (typeof trefferStatuses)[number];
export type CaseStatus = (typeof akteStatuses)[number];
export type Fields = {
  name: string;
  giver: string | null;
  kind: (typeof kinds)[number] | null;
  sourceUrl: string | null;
  checkedAt: string | null;
  rationale: string | null;
  deadlineState: (typeof deadlineStates)[number];
  deadline: string | null;
  amountState: (typeof amountStates)[number];
  amountFromCents: number | null;
  amountToCents: number | null;
};
export type RecordSummary = Fields & {
  id: string;
  version: number;
  status: LeadStatus | CaseStatus;
  /** Only the list of leads carries it. */
  fit?: Summary;
};
export type Lead = RecordSummary & {
  status: LeadStatus;
  rejectionReason: string | null;
  deadlineRule?: "jaehrlich" | "fenster" | "pausiert" | null;
};
export type Case = RecordSummary & {
  status: CaseStatus;
  trefferId: string | null;
  notes: string;
  discardReason: string | null;
  external: boolean;
};
export type History = {
  id: string;
  action: string;
  actorName: string;
  timestamp: number;
  details: {
    reason?: string;
    /** Case, lead or delivery status, depending on the action. */
    status?: string;
    accessName?: string;
    notesChanged?: boolean;
    fieldsChanged?: boolean;
    /** Title of a deadline or task. */
    title?: string;
  } | null;
};

export const statusLabel = {
  neu: m.new_status,
  verfolgt: m.followed_status,
  abgelehnt: m.rejected_status,
  entwurf: m.draft_status,
  eingereicht: m.submitted_status,
  bewilligt: m.approved_status,
  abgeschlossen: m.closed_status,
  verworfen: m.discarded_status,
  all: m.all_statuses,
  active: m.active_cases,
};
export const kindLabel = {
  Stiftung: m.kind_foundation,
  Lotterie: m.kind_lottery,
  Kommune: m.kind_municipality,
  Land: m.kind_state,
  Bund: m.kind_federal,
  EU: m.kind_eu,
  Unternehmen: m.kind_company,
  Sonstiges: m.kind_other,
};

export const dateLabel = (day: string) =>
  new Intl.DateTimeFormat(getLocale(), { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );
export const timestampLabel = (timestamp: number) =>
  new Intl.DateTimeFormat(getLocale(), {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(timestamp);

const euroDigits = (cents: number | string) => {
  const integer = BigInt(cents);
  return { euros: integer / 100n, fraction: String(integer % 100n).padStart(2, "0") };
};
export const germanEuros = (cents: number | string | null | undefined) => {
  if (cents == null) return "";
  const { euros, fraction } = euroDigits(cents);
  return `${euros.toLocaleString("de-DE")},${fraction}`;
};
export const eurosLabel = (cents: number | string) => {
  const { euros, fraction } = euroDigits(cents);
  return new Intl.NumberFormat(getLocale(), { style: "currency", currency: "EUR" })
    .formatToParts(euros)
    .map((part) => (part.type === "fraction" ? fraction : part.value))
    .join("");
};
export const amountLabel = ({ amountFromCents: from, amountToCents: to }: Fields) => {
  if (from !== null && to !== null)
    return from === to
      ? eurosLabel(from)
      : m.amount_between({ from: eurosLabel(from), to: eurosLabel(to) });
  if (from !== null) return m.amount_at_least({ amount: eurosLabel(from) });
  return to === null ? m.unknown() : m.amount_up_to({ amount: eurosLabel(to) });
};
export const deadlineLabel = ({ deadline, deadlineState }: Fields, today: string) => {
  if (deadline)
    return deadline < today ? m.expired({ date: dateLabel(deadline) }) : dateLabel(deadline);
  return deadlineState === "laufend" ? m.ongoing() : m.unknown();
};

export const listRecords = async (group: "treffer" | "akten", status?: string) => {
  const result = await api<{ rows: RecordSummary[]; today: string }>(
    `/${group}${status ? `?status=${encodeURIComponent(status)}` : ""}`,
  );
  if (!result.ok) throw new Error("Records unavailable");
  return result.data;
};

export const writeError = (error: string) => {
  const labels: Record<string, () => string> = {
    stale_version: m.stale_version,
    invalid_transition: m.invalid_transition,
    invalid_input: m.invalid_funding,
    unauthorized: m.session_expired,
    not_found: m.not_found,
    locked: m.locked_error,
  };
  return (labels[error] ?? m.error_generic)();
};

/** Following creates a case. A passed yearly date or window is not carried over, the next one is not known yet. */
export const statusRequest = (
  row: Lead | Case,
  status: LeadStatus | CaseStatus,
  reason: string | undefined,
  today: string,
) => {
  if (status !== "verfolgt") return ["status", { status, version: row.version, reason }] as const;
  const passed =
    "deadlineRule" in row &&
    (row.deadlineRule === "jaehrlich" || row.deadlineRule === "fenster") &&
    row.deadline !== null &&
    row.deadline < today;
  const body = {
    version: row.version,
    ideaId: null,
    deadlineState: passed ? "unklar" : row.deadlineState,
    deadline: passed ? null : row.deadline,
  };
  return ["akten", body] as const;
};

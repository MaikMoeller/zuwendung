import type {
  ChangeGroup,
  Rhythm,
  SourceResult,
} from "../../../../packages/foerderung/src/search.ts";
import { m } from "../paraglide/messages.js";

export const changeLabels: Record<ChangeGroup, () => string> = {
  frist: m.deadline,
  foerderhoehe: m.amount,
  foerderart: m.key_funding_type,
  foerderquote: m.key_rate,
  eigenanteil: m.key_own_share,
  foerderfaehige_kosten: m.key_eligible,
  beginn_vor_bewilligung: m.key_early_start,
  berichtspflichten: m.key_reporting,
  bedingung_geaendert: m.search_condition_changed,
  bedingung_neu: m.search_condition_added,
  bedingung_entfallen: m.search_condition_removed,
};

export const rhythmLabels: Record<Rhythm, () => string> = {
  woechentlich: m.search_weekly,
  monatlich: m.search_monthly,
  vierteljaehrlich: m.search_quarterly,
  aus: m.search_off,
};

export const resultLabels: Record<SourceResult, () => string> = {
  unveraendert: m.search_unchanged,
  geaendert: m.search_changed,
  nicht_pruefbar: m.search_uncheckable,
};

const commonErrors = {
  invalid_origin: m.search_invalid_origin,
  network: m.search_network,
};

export const sourceErrors = {
  ...commonErrors,
  invalid_input: m.search_invalid_input,
  too_large: m.search_invalid_input,
  manual_source: m.search_manual_source,
  source_in_use: m.search_source_in_use,
  duplicate: m.search_source_duplicate,
};

export const proposalErrors = {
  ...commonErrors,
  invalid_input: m.search_invalid_decision,
  too_large: m.search_invalid_decision,
  invalid_transition: m.search_invalid_transition,
  stale_version: m.search_change_stale,
};

export const acceptErrors = { ...proposalErrors, invalid_input: m.search_condition_limit };
export const pauseErrors = { ...commonErrors, invalid_input: m.search_pause_invalid };

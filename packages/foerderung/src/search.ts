import { addDays, calendarDays, plusMonths } from "./deadlines.ts";
import { source } from "./fields.ts";

export const rhythms = ["woechentlich", "monatlich", "vierteljaehrlich", "aus"] as const;
export type Rhythm = (typeof rhythms)[number];
export const sourceResults = ["unveraendert", "geaendert", "nicht_pruefbar"] as const;
export type SourceResult = (typeof sourceResults)[number];
export const changeGroups = [
  "frist",
  "foerderhoehe",
  "foerderart",
  "foerderquote",
  "eigenanteil",
  "foerderfaehige_kosten",
  "beginn_vor_bewilligung",
  "berichtspflichten",
  "bedingung_geaendert",
  "bedingung_neu",
  "bedingung_entfallen",
] as const;
export type ChangeGroup = (typeof changeGroups)[number];
export const changeStates = ["offen", "angenommen", "verworfen", "ersetzt"] as const;

/** Their terms forbid automatic reading, so a person checks them by hand. */
const manualHosts = [
  "d-s-e-e.de",
  "deutsche-stiftung-engagement-und-ehrenamt.de",
  "reflecta.network",
  "reflecta.org",
];
const aggregatorHosts = [...manualHosts, "foerderdatenbank.de"];
const retryDays = 7;
const longestGapDays = 10;

const onHost = (url: string, hosts: readonly string[]) => {
  const host = source(url)?.hostname.toLowerCase().replace(/\.+$/, "");
  return host !== undefined && hosts.some((known) => host === known || host.endsWith(`.${known}`));
};
export const manualOnly = (url: string) => onHost(url, manualHosts);
/** Collections of programmes. They give hints, but never prove what a funder says. */
export const aggregator = (url: string) => onHost(url, aggregatorHosts);

/** Characters a shell would act on, although an address may contain them as they are. */
const shellSigns = /['()$`\\]/g;
/**
 * One spelling per page: no fragment, host in lower case. Null for anything but http and https.
 * Assistants pass addresses on, so no address can close a quotation or start a command.
 */
export const sourceAddress = (value: string) => {
  const url = source(value);
  if (!url || !/^[\w.:[\]-]+$/.test(url.host)) return null;
  url.hash = "";
  return url.href.replace(
    shellSigns,
    (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`,
  );
};

/** The day after which something with this rhythm is due again. */
export const nextCheck = (day: string, rhythm: Rhythm) => {
  if (rhythm === "aus") return null;
  if (rhythm === "woechentlich") return addDays(day, 7);
  return plusMonths(day, rhythm === "monatlich" ? 1 : 3);
};
export const retryDay = (day: string) => addDays(day, retryDays);

type Plan = {
  rhythm: Rhythm;
  checkedOn: string | null;
  nextCheckOn: string | null;
  failures: number;
};
/** Never tried is due at once. A failed first try waits for its next date like any other. */
export const sourceDue = (today: string, plan: Plan) => {
  if (plan.rhythm === "aus") return false;
  if (plan.checkedOn === null && plan.failures === 0) return true;
  const next =
    plan.nextCheckOn ?? (plan.checkedOn === null ? null : nextCheck(plan.checkedOn, plan.rhythm));
  return next === null || next <= today;
};
export const manualCheckDue = (
  today: string,
  { rhythm, nextCheckOn }: Pick<Plan, "rhythm" | "nextCheckOn">,
) => rhythm === "aus" && nextCheckOn !== null && nextCheckOn <= today;

/** Dates and failure count after one check. Only a page that was read moves date and hash. */
export const afterCheck = (
  today: string,
  plan: Plan & { hash: string | null },
  check: { result: SourceResult; hash: string | null },
) =>
  check.result === "nicht_pruefbar"
    ? {
        checkedOn: plan.checkedOn,
        hash: plan.hash,
        nextCheckOn: retryDay(today),
        failures: plan.failures + 1,
      }
    : {
        checkedOn: today,
        hash: check.hash,
        nextCheckOn: nextCheck(today, plan.rhythm),
        failures: 0,
      };

export const partDue = (today: string, lastDone: string | null, rhythm: Rhythm) => {
  const next = lastDone === null ? today : nextCheck(lastDone, rhythm);
  return next !== null && next <= today;
};

/** Nothing is expected before the first run. */
export const runOverdue = (today: string, expectedSince: string | null) =>
  expectedSince !== null && calendarDays(expectedSince, today) > longestGapDays;

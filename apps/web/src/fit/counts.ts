import { m } from "../paraglide/messages.js";
import type { Condition, Counts } from "./types.ts";

/** Whether any condition counts. Suggestions are not a check. */
export const isChecked = ({ erfuellt, unklar, ausschluss }: Counts) =>
  erfuellt + unklar + ausschluss > 0;

/** What needs attention comes first: exclusions, then what is unclear, then what is met. */
export const conditionRank = (condition: Condition, ideaId: string | null) => {
  if (condition.state === "vorschlag") return 1;
  const subject = condition.kind === "verein" ? null : ideaId;
  const rating = condition.assessments.find(
    (entry) => entry.state === "bestaetigt" && entry.ideaId === subject,
  )?.rating;
  return { nicht_erfuellt: 0, unklar: 1, erfuellt: 2 }[rating ?? "unklar"];
};

export const counted = (
  count: number,
  one: () => string,
  many: (input: { count: number }) => string,
) => (count === 1 ? one() : many({ count }));

export const countsText = (counts: Counts) => {
  const { erfuellt: met, unklar: unclear, ausschluss, vorschlaege } = counts;
  const proposals = vorschlaege ? m.fit_proposals({ count: vorschlaege }) : "";
  // Zeros next to a suggestion would look like a result.
  if (proposals && !isChecked(counts)) return proposals;
  const excluded = counted(ausschluss, m.fit_excluded_one, m.fit_excluded);
  // A number never ends a line without its noun.
  const text = m.fit_counts({ met, unclear, excluded }).replace(/(\d) /g, "$1\u00a0");
  return proposals ? `${text} ${proposals}` : text;
};

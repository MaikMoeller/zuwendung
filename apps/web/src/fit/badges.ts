import type { IconNode, Tone } from "@zuwendung/ui";
import { Ban, Check, CircleQuestionMark, Sparkles } from "lucide";
import { m } from "../paraglide/messages.js";
import { counted, isChecked } from "./counts.ts";
import type { Counts, Summary } from "./types.ts";

export type FitBadge = { tone: Tone; icon?: IconNode; text: string };

export const hasCounts = ({ counts }: { counts: Counts }) =>
  Object.values(counts).some((count) => count > 0);

/**
 * The numbers for the badges. Those of an idea include the conditions of the club, while without an
 * idea every condition of a project counts as unclear. With several ideas their own lines tell what
 * is unclear.
 */
export const badgeCounts = ({ counts, ideas }: Summary): Counts => {
  const [first, ...others] = ideas.filter(hasCounts);
  if (!first) return counts;
  return others.length ? { ...counts, erfuellt: 0, unklar: 0 } : first.counts;
};

/**
 * How a programme fits, for a row of the list. The server counts conditions without a rating as
 * unclear, like those rated as unclear. So only a programme without any of these numbers was not
 * checked yet, no matter how many suggestions wait for someone.
 */
export const fitBadges = (fit: Summary): FitBadge[] => {
  const { erfuellt, unklar, ausschluss, vorschlaege } = badgeCounts(fit);
  const unchecked = ![fit, ...fit.ideas].some(({ counts }) => isChecked(counts));
  const badges: (FitBadge | false)[] = [
    unchecked && { tone: "neutral", text: m.fit_unchecked() },
    ausschluss > 0 && {
      tone: "danger",
      icon: Ban,
      text: counted(ausschluss, m.fit_excluded_one, m.fit_excluded),
    },
    unklar > 0 && {
      tone: "warning",
      icon: CircleQuestionMark,
      text: counted(unklar, m.fit_unclear_one, m.fit_unclear),
    },
    erfuellt > 0 &&
      !unklar &&
      !ausschluss && {
        tone: "success",
        icon: Check,
        text: vorschlaege ? m.fit_confirmed_met() : m.fit_all_met(),
      },
    vorschlaege > 0 && {
      tone: "info",
      icon: Sparkles,
      text: counted(vorschlaege, m.fit_suggestions_one, m.fit_suggestions),
    },
  ];
  return badges.filter((badge) => badge !== false);
};

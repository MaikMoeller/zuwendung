import type { IconNode, Tone } from "@zuwendung/ui";
import { Ban, Check, CircleQuestionMark, Sparkles } from "lucide";
import { m } from "../paraglide/messages.js";
import type { Counts, Summary } from "./types.ts";

export type FitBadge = { tone: Tone; icon?: IconNode; text: string };

const rated = (counts: Counts) => counts.erfuellt + counts.ausschluss > 0;
const counted = (count: number, one: () => string, many: (input: { count: number }) => string) =>
  count === 1 ? one() : many({ count });

/**
 * How a programme fits, for a row of the list. The server counts conditions without a rating as
 * unclear, so a programme without any other rating says that nobody checked it yet.
 */
export const fitBadges = (fit: Summary): FitBadge[] => {
  const { erfuellt, unklar, ausschluss, vorschlaege } = fit.counts;
  const unchecked = !rated(fit.counts) && !fit.ideas.some((idea) => rated(idea.counts));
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
      !ausschluss && { tone: "success", icon: Check, text: m.fit_all_met() },
    vorschlaege > 0 && {
      tone: "info",
      icon: Sparkles,
      text: counted(vorschlaege, m.fit_suggestions_one, m.fit_suggestions),
    },
  ];
  return badges.filter((badge) => badge !== false);
};

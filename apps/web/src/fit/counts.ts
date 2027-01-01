import { m } from "../paraglide/messages.js";
import type { Counts } from "./types.ts";

export const countsText = (counts: Counts) => {
  const text = m.fit_counts({
    met: counts.erfuellt,
    unclear: counts.unklar,
    excluded: counts.ausschluss,
  });
  return counts.vorschlaege ? `${text} ${m.fit_proposals({ count: counts.vorschlaege })}` : text;
};

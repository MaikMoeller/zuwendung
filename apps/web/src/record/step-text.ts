import { dateLabel } from "../funding.ts";
import type { DaysLeft } from "../next-step.ts";
import { m } from "../paraglide/messages.js";

/** How much time is left, in words */
export const daysText = (left: DaysLeft) => {
  if (left.kind !== "datum") {
    const texts = {
      laufend: m.step_day_ongoing,
      pausiert: m.step_day_paused,
      unklar: m.step_day_unknown,
    };
    return texts[left.kind]();
  }
  const date = dateLabel(left.date);
  if (left.days < 0) return m.step_day_passed({ date });
  if (left.days === 0) return m.step_day_today({ date });
  return left.days === 1 ? m.step_day_one({ date }) : m.step_days({ date, count: left.days });
};

import type { Preview } from "./types.ts";

/** What the person decided, by booking number. */
export type Choices = {
  confirmed: Record<string, boolean>;
  /** "foerderung", "erstattung" or nothing */
  role: Record<string, string>;
  target: Record<string, string>;
};
export const noChoices: Choices = { confirmed: {}, role: {}, target: {} };

/** Null if an income with a chosen kind has no target yet. */
export const selection = (preview: Preview, choices: Choices) => {
  const income = [];
  for (const { number } of preview.rows) {
    const role = choices.role[number];
    if (!role) continue;
    const target = choices.target[number];
    if (!target) return null;
    if (role === "foerderung") income.push({ number, role, akteId: target });
    else if (target.startsWith("id:")) income.push({ number, role, paymentId: target.slice(3) });
    else income.push({ number, role, expenseNumber: target.slice("number:".length) });
  }
  // Choosing a new target for a stored income is the confirmation, there is no box to tick then.
  const confirmed = preview.rows
    .filter((row) =>
      row.requiresConfirmation ? choices.confirmed[row.number] : row.id && choices.role[row.number],
    )
    .map((row) => row.number);
  return { checksum: preview.checksum, confirmed, income };
};

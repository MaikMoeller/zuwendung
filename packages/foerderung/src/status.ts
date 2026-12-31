const transitions = {
  Treffer: {
    neu: ["verfolgt", "abgelehnt"],
    verfolgt: [],
    abgelehnt: [],
  },
  Akte: {
    entwurf: ["eingereicht"],
    eingereicht: ["bewilligt", "abgelehnt"],
    bewilligt: ["abgeschlossen"],
    abgelehnt: [],
    abgeschlossen: [],
  },
} as const;

export type Item = keyof typeof transitions;

export const trefferStatuses = ["neu", "verfolgt", "abgelehnt"] as const;
export const akteStatuses = [
  "entwurf",
  "eingereicht",
  "bewilligt",
  "abgelehnt",
  "abgeschlossen",
] as const;

export const transition = (item: Item, from: string, to: string) => {
  const rules: Record<string, readonly string[]> = transitions[item];
  return Object.hasOwn(rules, from) && rules[from]?.includes(to)
    ? { ok: true as const, status: to }
    : { ok: false as const, reason: "invalid_transition" };
};

const transitions = {
  Treffer: {
    neu: ["verfolgt", "abgelehnt"],
    verfolgt: [],
    abgelehnt: ["neu"],
  },
  Akte: {
    entwurf: ["eingereicht", "verworfen"],
    eingereicht: ["bewilligt", "abgelehnt"],
    bewilligt: ["abgeschlossen"],
    abgelehnt: [],
    abgeschlossen: [],
    verworfen: ["entwurf"],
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
  "verworfen",
] as const;

export const transition = (item: Item, from: string, to: string) => {
  const rules: Record<string, readonly string[]> = transitions[item];
  return Object.hasOwn(rules, from) && rules[from]?.includes(to)
    ? { ok: true as const, status: to }
    : { ok: false as const, reason: "invalid_transition" };
};

export * from "./application.ts";
export * from "./deadlines.ts";
export * from "./fields.ts";
export * from "./fit.ts";
export * from "./payment-import.ts";
export * from "./report.ts";
export * from "./report-check.ts";
export * from "./search.ts";

import { describe, expect, it } from "vitest";
import { akteStatuses, type Item, transition, trefferStatuses } from "./status.ts";

describe("status transitions", () => {
  it.each([
    {
      item: "Treffer",
      statuses: trefferStatuses,
      allowed: ["neu:verfolgt", "neu:abgelehnt", "abgelehnt:neu"],
    },
    {
      item: "Akte",
      statuses: akteStatuses,
      allowed: [
        "entwurf:eingereicht",
        "entwurf:verworfen",
        "verworfen:entwurf",
        "eingereicht:bewilligt",
        "eingereicht:abgelehnt",
        "bewilligt:abgeschlossen",
      ],
    },
  ] satisfies { item: Item; statuses: readonly string[]; allowed: string[] }[])(
    "validates every pair for $item",
    ({ item, statuses, allowed }) => {
      for (const from of [...statuses, "constructor"]) {
        for (const to of [...statuses, "unknown"]) {
          expect(transition(item, from, to)).toEqual(
            allowed.includes(`${from}:${to}`)
              ? { ok: true, status: to }
              : { ok: false, reason: "invalid_transition" },
          );
        }
      }
    },
  );
});

import {
  amountStates,
  deadlineRules,
  deadlineStates,
  rhythms,
  source,
} from "@zuwendung/foerderung";
import { z } from "zod";
import { id } from "../application/input.ts";
import {
  conditionShape,
  createCondition,
  fixedFits,
  keyDataShape,
  ruleFits,
  windowFits,
} from "../fit/input.ts";
import { rating } from "../fit/intake-input.ts";
import { plainText, reason, version } from "../funding-input.ts";

/** Upper bounds of one request and of one answer to an assistant. */
export const limits = { batch: 100, parts: 250 } as const;

const date = z.iso.date();
const address = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine(plainText)
    .refine((value) => source(value) !== null);
const link = address(2048);
/** Percent-encoding makes a stored address up to nine times as long as the one entered. */
const storedLink = address(9 * 2048);
const text = (max: number) => z.string().trim().max(max).refine(plainText);
const cents = z.int().nonnegative().nullable();

export const createSource = z.strictObject({
  url: link,
  giverId: id.nullable(),
  rhythm: z.enum(rhythms),
  nextCheckOn: date.nullable(),
});
export const updateSource = createSource.extend({
  url: storedLink,
  version,
  checkedOn: date.nullable(),
});
export const setPause = z.strictObject({ version, paused: z.boolean() });
export const rejectChange = z.strictObject({ version, reason: reason.optional() });

const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const sourceReports = z.strictObject({
  sources: z
    .array(
      z
        .strictObject({
          id: id.describe("Kennung aus suchauftrag_lesen"),
          result: z.enum(["unveraendert", "geaendert", "nicht_pruefbar"]),
          hash: hash
            .nullable()
            .describe("SHA-256 des gelesenen Stands aus dem Skript, null bei nicht_pruefbar"),
        })
        // Without a page there is no state, and a page that was read always has one.
        .refine((value) => (value.result === "nicht_pruefbar") === (value.hash === null)),
    )
    .min(1)
    .max(limits.batch),
});

const deadline = z
  .strictObject({
    deadlineState: z.enum(deadlineStates),
    deadline: date.nullable(),
    deadlineRule: z.enum(deadlineRules).nullable(),
    deadlineFrom: date.nullable(),
    deadlineFixed: z.boolean(),
  })
  .refine((value) => (value.deadlineState === "bekannt") === (value.deadline !== null))
  .refine(ruleFits)
  .refine(windowFits)
  .refine(fixedFits);
const amount = z
  .strictObject({
    amountState: z.enum(amountStates),
    amountFromCents: cents,
    amountToCents: cents,
  })
  .refine(
    ({ amountState, amountFromCents: from, amountToCents: to }) =>
      (amountState === "bekannt") === (from !== null || to !== null) &&
      (from === null || to === null || from <= to),
  );
const { fundingType, fundingRate, ownShare, eligibleCosts, earlyStart, reportingDuties } =
  keyDataShape;
const group = <N extends string, V extends z.ZodType>(name: N, value: V) =>
  z.strictObject({ group: z.literal(name), value });
const read = {
  conditionId: id.describe("Kennung der Bedingung aus treffer_lesen"),
  conditionVersion: version.describe("contentVersion aus treffer_lesen"),
};

/** The same rules as for a person who enters the value by hand. */
export const change = z.discriminatedUnion("group", [
  group("frist", deadline),
  group("foerderhoehe", amount),
  group("foerderart", z.strictObject({ fundingType })),
  group("foerderquote", z.strictObject({ fundingRate })),
  group("eigenanteil", z.strictObject({ ownShare })),
  group("foerderfaehige_kosten", z.strictObject({ eligibleCosts })),
  group("beginn_vor_bewilligung", z.strictObject({ earlyStart })),
  group("berichtspflichten", z.strictObject({ reportingDuties })),
  group("bedingung_geaendert", z.strictObject(conditionShape)).extend(read),
  group("bedingung_neu", createCondition),
  z.strictObject({ group: z.literal("bedingung_entfallen"), ...read }),
]);
export const proposeChange = z.strictObject({
  trefferId: id.describe("Kennung des Treffers"),
  change,
  passage: text(500).min(1).describe("Fundstelle, zum Beispiel Abschnitt oder Seite"),
  sourceUrl: link.describe("Seite des Förderers, auf der der neue Wert steht"),
  checkedAt: date,
});
export const proposeRating = rating.extend({
  trefferId: id,
  conditionId: id,
  conditionVersion: version.describe("contentVersion aus suchauftrag_lesen"),
});

const count = z.int().min(0).max(100_000);
export const reportRun = z.strictObject({
  parts: z
    .array(z.string().min(1).max(250))
    .max(limits.parts)
    .describe("Schlüssel der erledigten Teile aus suchauftrag_lesen"),
  numbers: z.strictObject({
    newPrograms: count,
    changes: count,
    sources: count,
    ratings: count,
  }),
  remark: text(500),
});

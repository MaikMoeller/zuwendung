import { costKinds } from "@zuwendung/foerderung";
import { z } from "zod";
import { plainText, reason, version } from "../funding-input.ts";

export const id = z.string().min(1).max(200);
const text = (max: number) => z.string().max(max).refine(plainText);
const heading = text(200).trim().min(1);
const mail = {
  // Mail programs decode "=?...?=", so the recipient would read something else than the preview shows.
  subject: text(200).refine((value) => !/\p{Cc}|=\?/u.test(value)),
  body: text(12_000),
};

export const way = z
  .discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("email"), recipient: text(254), ...mail }),
    z.strictObject({ kind: z.literal("portal"), url: text(2048) }),
    z.strictObject({ kind: z.literal("post") }),
  ])
  .nullable();
export const setWay = z.strictObject({ version, way });
export const writeText = z.strictObject({
  version,
  textId: id.optional(),
  heading,
  instruction: text(5000),
  text: text(40_000),
  limit: z.int().positive().nullable(),
  position: z.int().min(0).max(99).optional(),
});
export const writeCover = z.strictObject({ version, ...mail });
export const writeCosts = z.strictObject({
  version,
  items: z
    .strictObject({ kind: z.enum(costKinds), label: heading, cents: z.int().nonnegative() })
    .array()
    .max(200),
});
export const waiveCosts = z.strictObject({ version, waived: z.boolean() });
export const askQuestion = z.strictObject({ version, question: reason });
export const resolveQuestion = z.strictObject({
  version,
  status: z.enum(["beantwortet", "nicht_noetig"]),
  answer: reason,
});
export const selectDocument = z.strictObject({ version, documentId: id });
export const withVersion = z.strictObject({ version });
export const checksum = z.strictObject({ checksum: z.string().regex(/^[0-9a-f]{64}$/) });
export const sendConfirmation = checksum.extend({ confirmed: z.literal(true) });
export const resolveSubmission = z.strictObject({ attemptId: id, arrived: z.boolean() });
export const submitPackage = checksum.extend({
  submittedAt: z.int().nonnegative(),
  reference: reason.optional(),
});
export const expiry = z.iso.date().nullable();

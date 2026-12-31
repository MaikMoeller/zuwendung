import { z } from "zod";

export const noticeVersion = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const noticeFileVersion = z.strictObject({ version: noticeVersion });
export const uploadVersion = z
  .string()
  .regex(/^(0|[1-9][0-9]*)$/)
  .transform(Number)
  .pipe(noticeVersion);
export const noticeFields = z
  .strictObject({
    version: noticeVersion,
    grantedCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable(),
    date: z.iso.date().nullable(),
    reference: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .regex(/^[^\p{Cc}\p{Zl}\p{Zp}]+$/u)
      .nullable(),
    periodFrom: z.iso.date().nullable(),
    periodTo: z.iso.date().nullable(),
  })
  .refine(({ periodFrom, periodTo }) => !periodFrom || !periodTo || periodFrom <= periodTo);

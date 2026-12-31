import { obligationKinds } from "@zuwendung/foerderung";
import { z } from "zod";
import { title } from "../deadlines/input.ts";
import { plainText, reason, version } from "../funding-input.ts";

const text = (max: number) => z.string().trim().max(max).refine(plainText);
const date = z.iso.date().nullable();
export const obligationFields = {
  kind: z.enum(obligationKinds),
  title,
  /** Null means nobody knows the date yet. */
  due: date,
  source: text(1000),
  requirements: text(5000),
  includeReceipts: z.boolean(),
};
export const createObligation = z.strictObject(obligationFields);
export const changeObligation = createObligation.extend({ version });
export const fulfilObligation = z.strictObject({ version, note: reason });

export const setPeriod = z
  .strictObject({ version, from: date, to: date })
  .refine(({ from, to }) => from === null || to === null || from <= to);
export const explain = z.strictObject({
  version,
  key: z.string().min(1).max(300),
  /** An empty text takes the explanation back. */
  text: text(2000),
});

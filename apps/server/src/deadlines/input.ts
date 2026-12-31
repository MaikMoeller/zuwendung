import { entryKinds } from "@zuwendung/foerderung";
import { z } from "zod";
import { id } from "../application/input.ts";
import { version } from "../funding-input.ts";

export const assignment = z.strictObject({ version, assigneeId: id.nullable() });
export const title = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[^\p{Cc}\p{Zl}\p{Zp}]+$/u)
  .refine((value) => Boolean(value.trim()));
const fields = {
  title,
  due: z.iso.date().nullable(),
  note: z.string().max(1000),
  assigneeId: id.nullable(),
};
export const createEntry = z.strictObject({ kind: z.enum(entryKinds), ...fields });
export const updateEntry = z.strictObject({ version, ...fields });
export const toggleEntry = z.strictObject({ version, done: z.boolean() });
export const readEntries = z.strictObject({ akteId: id.optional() });
export const createToolEntry = createEntry.extend({ akteId: id });
export const updateToolEntry = updateEntry.extend({ akteId: id, entryId: id });

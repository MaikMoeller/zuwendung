import { bookingNumber } from "@zuwendung/foerderung";
import { z } from "zod";
import { version } from "../funding-input.ts";

const id = z.string().trim().min(1).max(100);
const number = z.string().regex(bookingNumber);
const reason = z.string().trim().min(1).max(2_000);
const cents = z.int().nonnegative();
export const hash = z.string().regex(/^[0-9a-f]{64}$/);

export const importSelection = z.strictObject({
  checksum: hash,
  confirmed: z.array(number).default([]),
  income: z
    .array(
      z.union([
        z.strictObject({ number, role: z.literal("foerderung"), akteId: id }),
        z.strictObject({ number, role: z.literal("erstattung"), paymentId: id }),
        z.strictObject({ number, role: z.literal("erstattung"), expenseNumber: number }),
      ]),
    )
    .default([]),
});
export type ImportSelection = z.infer<typeof importSelection>;

export const expenseFilters = z.strictObject({
  q: z.string().trim().max(200).optional(),
  year: z.coerce.number().int().min(1).max(9999).optional(),
  unallocated: z.enum(["true", "false"]).optional(),
  withoutReceipt: z.enum(["true", "false"]).optional(),
  akteId: id.optional(),
});

export const withVersion = z.strictObject({ version });
export const withoutReceipt = withVersion.extend({ reason: reason.nullable() });
export const linkFile = z.strictObject({ sha256: hash, paymentId: id });
export const uploadLinks = z.array(linkFile);

const planVersion = z.int().nonnegative();
export const copyPlan = z.strictObject({ version: planVersion, applicationVersion: version });
export const writePlan = z.strictObject({
  version: planVersion,
  items: z
    .array(
      z.strictObject({
        id: id.optional(),
        label: z.string().trim().min(1).max(500),
        plannedCents: cents,
      }),
    )
    .max(250),
});

const amounts = {
  projectCents: cents.positive(),
  fundedCents: cents,
};
export const fits = (value: { projectCents: number; fundedCents: number }) =>
  value.fundedCents <= value.projectCents;
const allocation = z.strictObject({
  ...amounts,
  itemId: id,
  note: z.string().trim().max(2_000).default(""),
});
export const propose = allocation.extend({ paymentId: id }).refine(fits);
export const changeAllocation = allocation.extend({ version }).refine(fits);
export const confirm = withVersion.extend({ correction: allocation.refine(fits).optional() });

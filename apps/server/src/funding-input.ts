import { amountStates, deadlineStates, kinds, source } from "@zuwendung/foerderung";
import { z } from "zod";

export const plainText = (value: string) => !value.includes("\0") && value.isWellFormed();
const text = () => z.string().refine(plainText);
const name = text().trim().min(1).max(200);
const date = z.iso.date();
const link = text()
  .trim()
  .max(2048)
  .refine((value) => source(value) !== null);
const cents = z.int().nonnegative().nullable();
export const reason = text().trim().min(1).max(1000);
export const maxNotesLength = 2500;
export const notes = text().trim().max(maxNotesLength);
export const noteParagraph = notes.min(1);
export const version = z.int().positive();

const funding = z.strictObject({
  name,
  giver: name.nullable(),
  kind: z.enum(kinds).nullable(),
  sourceUrl: link.nullable(),
  checkedAt: date.nullable(),
  deadlineState: z.enum(deadlineStates),
  deadline: date.nullable(),
  amountState: z.enum(amountStates),
  amountFromCents: cents,
  amountToCents: cents,
  rationale: reason.nullable(),
});
export const trefferFields = funding.extend({
  giver: name,
  kind: z.enum(kinds),
  sourceUrl: link,
  checkedAt: date,
  rationale: reason,
});

export const consistent = ({
  deadlineState,
  deadline,
  amountState,
  amountFromCents,
  amountToCents,
}: z.infer<typeof funding>) =>
  (deadlineState === "bekannt") === (deadline !== null) &&
  (amountState === "bekannt") === (amountFromCents !== null || amountToCents !== null) &&
  (amountFromCents === null || amountToCents === null || amountFromCents <= amountToCents);

export const createTreffer = trefferFields
  .extend({ confirmDuplicate: z.boolean().optional() })
  .refine(consistent);
export const createMcpTreffer = trefferFields.refine(consistent);
export const updateTreffer = trefferFields.extend({ version }).refine(consistent);
export const createAkte = funding
  .extend({
    giver: name,
    kind: z.enum(kinds),
    notes,
    confirmDuplicate: z.boolean().optional(),
    status: z.enum(["entwurf", "eingereicht", "bewilligt"]),
  })
  .refine(consistent);
export const updateAkte = funding.extend({ notes, version }).refine(consistent);
export const akteFields = funding.refine(consistent);
export const patchAkte = funding.partial().extend({ version });

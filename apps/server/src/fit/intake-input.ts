import { ratings } from "@zuwendung/foerderung";
import { z } from "zod";
import { id } from "../application/input.ts";
import { consistent, reason, trefferFields } from "../funding-input.ts";
import {
  createCondition,
  createDocument,
  createDuty,
  fixedFits,
  keyDataShape,
  limits,
  ruleFits,
  windowFits,
} from "./input.ts";

export const rating = z.strictObject({
  ideaId: id.nullable(),
  /** From reading the profile or the idea, so a rating never counts for contents nobody read. */
  subjectStamp: z.string().min(1).max(64).describe("stamp aus profil_lesen oder ideen_lesen"),
  rating: z.enum(ratings),
  reason,
});

/** A new programme as an assistant sends it, with everything that belongs to it. */
export const createLead = trefferFields
  .extend(z.strictObject(keyDataShape).partial().shape)
  .extend({
    conditions: z
      .array(
        createCondition.extend({
          assessments: z
            .array(rating)
            .max(limits.links + 1)
            .optional(),
        }),
      )
      .max(limits.conditions)
      .optional(),
    // No file here, only a person links documents of the club.
    documents: z
      .array(createDocument.omit({ fileId: true }))
      .max(limits.documents)
      .optional(),
    duties: z.array(createDuty).max(limits.duties).optional(),
  })
  // Together with the other limits this keeps the largest programme below the size of a request.
  .refine(
    ({ conditions = [] }) =>
      conditions.reduce((sum, { assessments = [] }) => sum + assessments.length, 0) <=
      limits.ratings,
  )
  .refine(consistent)
  .refine(ruleFits)
  .refine(windowFits)
  .refine(fixedFits);

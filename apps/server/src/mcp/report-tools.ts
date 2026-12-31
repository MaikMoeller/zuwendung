import { and, eq } from "drizzle-orm";
import { z } from "zod";
import * as content from "../application/input.ts";
import type { Db } from "../db/open.ts";
import { payment } from "../db/payment-schema.ts";
import { proposeAllocation, readAllocations } from "../payments/allocations.ts";
import { readExpenses } from "../payments/expenses.ts";
import { fits, propose } from "../payments/input.ts";
import { readPlan } from "../payments/plan.ts";
import { reportEdits } from "../reports/draft.ts";
import { createObligation as obligationInput } from "../reports/input.ts";
import { createObligation } from "../reports/obligations.ts";
import { obligationsFor } from "../reports/read.ts";
import { publicReport } from "../reports/subject.ts";
import type { Register } from "./tool.ts";

const akteId = content.id.describe("Kennung der Akte");
const pflichtId = content.id.describe("Kennung der Pflicht aus pflichten_lesen");
const caseRead = z.strictObject({ akteId });
const obligation = obligationInput.extend({ akteId });
const expenses = z.strictObject({
  q: z.string().trim().max(200).optional(),
  year: z.int().min(1).max(9999).optional(),
  unallocated: z.boolean().optional(),
  withoutReceipt: z.boolean().optional(),
});
const proposal = z.strictObject({ akteId, ...propose.shape }).refine(fits);
const reportRead = z.strictObject({ pflichtId });
const text = content.writeText.extend({ pflichtId });
const cover = content.writeCover.extend({ pflichtId });
const question = content.askQuestion.extend({ pflichtId });

/** Money from funders is only ever a sum here, their names stay in the app. */
const received = (db: Db, id: string) =>
  db
    .select({ cents: payment.amountCents })
    .from(payment)
    .where(and(eq(payment.akteId, id), eq(payment.role, "foerderung")))
    .all()
    .reduce((sum, { cents }) => sum + cents, 0);

const readObligations = (db: Db, id: string) => {
  const plan = readPlan(db, id);
  if ("error" in plan) return plan;
  const proposals = readAllocations(db, id);
  if ("error" in proposals) return proposals;
  return {
    obligations: obligationsFor(db, id).map(
      ({ entryId: _entry, fulfilledBy: _person, ...row }) => row,
    ),
    plan: plan.items.map(({ id, label, plannedCents, projectCents, fundedCents }) => ({
      id,
      label,
      plannedCents,
      projectCents,
      fundedCents,
    })),
    allocations: proposals.allocations.map(
      ({ paymentId, itemId, projectCents, fundedCents, state }) => ({
        paymentId,
        itemId,
        projectCents,
        fundedCents,
        state,
      }),
    ),
    receivedCents: received(db, id),
  };
};

const flag = (value?: boolean) => (value ? ("true" as const) : undefined);
const listExpenses = (
  db: Db,
  { unallocated, withoutReceipt, ...filters }: z.infer<typeof expenses>,
) => ({
  expenses: readExpenses(db, {
    ...filters,
    unallocated: flag(unallocated),
    withoutReceipt: flag(withoutReceipt),
  })
    .expenses.filter(({ role }) => role === "ausgabe")
    .map((row) => ({
      id: row.id,
      year: row.year,
      number: row.number,
      date: row.date,
      name: row.name,
      purpose: row.purpose,
      paidCents: row.paidCents,
      availableCents: row.availableCents,
      allocated: row.allocated,
      documented: row.documented,
      missing: row.missing,
      checked: row.checked,
    })),
});

const readReportDraft = async (db: Db, id: string) => {
  const result = await publicReport(db, id);
  if ("error" in result) return result;
  const { approval: _approval, submission: _submission, files: _files, ...draft } = result;
  return {
    ...draft,
    receiptList: draft.receiptList.map(({ position, paymentIds, reason, receipt }) => ({
      position,
      paymentIds,
      reason,
      receipt: receipt && {
        date: receipt.date,
        kind: receipt.kind,
        issuer: receipt.issuer,
        number: receipt.number,
        amountCents: receipt.amountCents,
      },
    })),
  };
};

type Access = { personId: string; name: string };

/** Confirming, explaining, approving and sending are missing on purpose. */
export const reportTools = (db: Db, now: () => number) => {
  const create = createObligation(db, now);
  const { writeText, writeCover, askQuestion } = reportEdits(db, now);
  return ({ personId, name }: Access) => ({
    readObligations: ({ akteId }: z.infer<typeof caseRead>) => readObligations(db, akteId),
    createObligation: ({ akteId, ...fields }: z.infer<typeof obligation>) =>
      create(personId, akteId, fields, name),
    listExpenses: (filters: z.infer<typeof expenses>) => listExpenses(db, filters),
    propose: ({ akteId, ...allocation }: z.infer<typeof proposal>) =>
      proposeAllocation(db, now, personId, akteId, allocation, name),
    readReport: ({ pflichtId }: z.infer<typeof reportRead>) => readReportDraft(db, pflichtId),
    writeReportText: ({ pflichtId, ...value }: z.infer<typeof text>) =>
      writeText(personId, pflichtId, value, name),
    writeReportCover: ({ pflichtId, ...value }: z.infer<typeof cover>) =>
      writeCover(personId, pflichtId, value, name),
    askReportQuestion: ({ pflichtId, ...value }: z.infer<typeof question>) =>
      askQuestion(personId, pflichtId, value, name),
  });
};
export type ReportActions = ReturnType<ReturnType<typeof reportTools>>;

const registerObligationTools = (register: Register, actions: ReportActions) => {
  register(
    "pflichten_lesen",
    "Liest Pflichten aus dem Bescheid, Positionen im Kostenplan, Zuordnungen und erhaltene Förderung einer Akte.",
    caseRead,
    true,
    actions.readObligations,
  );
  register(
    "pflicht_anlegen",
    "Legt eine Pflicht aus dem Bescheid mit Fundstelle an. Unbekanntes Datum als null.",
    obligation,
    false,
    actions.createObligation,
  );
  register(
    "ausgaben_lesen",
    "Liest Ausgaben aus der Buchhaltung mit noch verfügbarem Betrag. Optional nach Text, Jahr, fehlender Zuordnung oder fehlendem Beleg filtern.",
    expenses,
    true,
    actions.listExpenses,
  );
  register(
    "zuordnung_vorschlagen",
    "Schlägt vor, eine Ausgabe einer Position im Kostenplan zuzuordnen. Verwende ganze Cent. Eine Person bestätigt den Vorschlag in der App.",
    proposal,
    false,
    actions.propose,
  );
};

export const registerReportTools = (register: Register, actions: ReportActions) => {
  registerObligationTools(register, actions);
  register(
    "bericht_lesen",
    "Liest den Bericht zu einer Pflicht mit Version, Zahlen, offenen Punkten, Hinweisen und Belegliste.",
    reportRead,
    true,
    actions.readReport,
  );
  register(
    "bericht_text_schreiben",
    "Legt einen Berichtstext an oder ändert ihn mit aktueller Version und optionaler Position ab null.",
    text,
    false,
    actions.writeReportText,
  );
  register(
    "bericht_anschreiben_aendern",
    "Ändert Betreff und Anschreiben des Berichts für den gewählten Weg E-Mail.",
    cover,
    false,
    actions.writeReportCover,
  );
  register(
    "bericht_frage_stellen",
    "Fügt dem Bericht eine offene Frage hinzu.",
    question,
    false,
    actions.askReportQuestion,
  );
};

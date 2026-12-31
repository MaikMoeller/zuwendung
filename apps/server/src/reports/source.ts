import {
  currentExplanations,
  deviationsFor,
  inPeriod,
  type ReportContent,
  reportFigures,
} from "@zuwendung/foerderung";
import { and, asc, eq, isNotNull, ne, sql } from "drizzle-orm";
import { grantNotice } from "../db/deadline-schema.ts";
import {
  allocation,
  grantPlanItem,
  payment,
  paymentUsage,
  receipt,
  receiptPayment,
} from "../db/payment-schema.ts";
import { obligation, report } from "../db/report-schema.ts";
import { akte, club } from "../db/schema.ts";
import { hash } from "../dispatch/approval.ts";
import type { ReadDb } from "../dispatch/subject.ts";

/** Attachments carry the number from the receipt list, not whatever the file was called. */
const extensions = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" } as const;
const attachmentName = (position: number, type: string) =>
  `Beleg ${String(position).padStart(2, "0")}.${extensions[type as keyof typeof extensions]}`;

export const initialContent: ReportContent = {
  way: null,
  texts: [],
  questions: [],
  period: { from: null, to: null },
  explanations: [],
};

const unknownNotice = {
  grantedCents: null,
  date: null,
  reference: null,
  periodFrom: null,
  periodTo: null,
};
const noticeOf = (db: ReadDb, akteId: string) =>
  db
    .select({
      grantedCents: grantNotice.grantedCents,
      date: grantNotice.date,
      reference: grantNotice.reference,
      periodFrom: grantNotice.periodFrom,
      periodTo: grantNotice.periodTo,
    })
    .from(grantNotice)
    .where(eq(grantNotice.akteId, akteId))
    .get() ?? unknownNotice;

const allocationsOf = (db: ReadDb, akteId: string, period: ReportContent["period"]) =>
  db
    .select({ allocation, payment, paidCents: paymentUsage.paidCents })
    .from(allocation)
    .innerJoin(payment, eq(payment.id, allocation.paymentId))
    .innerJoin(paymentUsage, eq(paymentUsage.paymentId, payment.id))
    .where(eq(allocation.akteId, akteId))
    .orderBy(asc(payment.date), asc(payment.year), asc(payment.number), asc(allocation.id))
    .all()
    .filter((row) => inPeriod(row.payment.date, period));

/** Files stay in the database, only their hash and size are needed until a preview is drawn. */
const receiptsOf = (db: ReadDb, paymentId: string) =>
  db
    .select({
      id: receipt.id,
      sha256: receipt.sha256,
      date: receipt.date,
      kind: receipt.kind,
      issuer: receipt.issuer,
      number: receipt.number,
      amountCents: receipt.amountCents,
      match: receipt.match,
      type: receipt.fileType,
      size: sql<number>`length(${receipt.content})`,
    })
    .from(receiptPayment)
    .innerJoin(receipt, eq(receipt.id, receiptPayment.receiptId))
    .where(and(eq(receiptPayment.paymentId, paymentId), isNotNull(receipt.content)))
    .orderBy(asc(receipt.date), asc(receipt.id))
    .all();

const refundsOf = (db: ReadDb, paymentId: string) =>
  db
    .select({ id: payment.id, missing: payment.missing })
    .from(payment)
    .where(eq(payment.refundOf, paymentId))
    .orderBy(asc(payment.id))
    .all();

const sharedWithOthers = (db: ReadDb, akteId: string, paymentId: string) =>
  Boolean(
    db
      .select({ id: allocation.id })
      .from(allocation)
      .where(
        and(
          eq(allocation.paymentId, paymentId),
          eq(allocation.state, "bestaetigt"),
          ne(allocation.akteId, akteId),
        ),
      )
      .get(),
  );

type Allocations = ReturnType<typeof allocationsOf>;
const paymentsOf = (db: ReadDb, akteId: string, confirmed: Allocations) =>
  [...new Map(confirmed.map((row) => [row.payment.id, row])).values()].map(
    ({ payment: { id, year, number, date, name, purpose, ...row }, paidCents }) => {
      const own = confirmed.filter((entry) => entry.payment.id === id);
      const total = (key: "projectCents" | "fundedCents") =>
        own.reduce((sum, entry) => sum + entry.allocation[key], 0);
      const receipts = receiptsOf(db, id);
      const documented = receipts.some(({ match }) => match !== "Beilage");
      return {
        fields: {
          id,
          year,
          number,
          date,
          name,
          purpose,
          /** The invoice before refunds, the paid amount is what is left of it. */
          amountCents: row.amountCents,
          paidCents,
          projectCents: total("projectCents"),
          fundedCents: total("fundedCents"),
          /** Only stands in for a receipt, a real one makes it obsolete. */
          noReceiptReason: documented ? null : row.noReceiptReason,
          documented: documented || row.noReceiptReason !== null,
        },
        receipts,
        lost: [{ id, missing: row.missing }, ...refundsOf(db, id)]
          .filter(({ missing }) => missing)
          .map((entry) => entry.id),
        checked: row.checked,
        shared: sharedWithOthers(db, akteId, id),
      };
    },
  );

type Payments = ReturnType<typeof paymentsOf>;
/** Every receipt has one number, also when it documents several payments. */
const receiptList = (payments: Payments) => {
  const entries = payments.flatMap(({ fields, receipts }) => [
    ...receipts.map((file) => ({ key: file.id, file, reason: null })),
    ...(fields.noReceiptReason === null
      ? []
      : [{ key: `none:${fields.id}`, file: null, reason: fields.noReceiptReason }]),
  ]);
  return [...new Map(entries.map((entry) => [entry.key, entry])).values()].map(
    ({ key, file, reason }, index) => ({
      position: index + 1,
      paymentIds: payments
        .filter(
          ({ fields, receipts }) =>
            key === `none:${fields.id}` || receipts.some(({ id }) => id === key),
        )
        .map(({ fields }) => fields.id),
      reason,
      receipt: file,
    }),
  );
};

const fundingOf = (db: ReadDb, akteId: string, period: ReportContent["period"]) =>
  db
    .select({
      id: payment.id,
      date: payment.date,
      amountCents: payment.amountCents,
      missing: payment.missing,
    })
    .from(payment)
    .where(and(eq(payment.akteId, akteId), eq(payment.role, "foerderung")))
    .orderBy(asc(payment.date), asc(payment.id))
    .all()
    .filter(({ date }) => inPeriod(date, period));

const planOf = (db: ReadDb, akteId: string) =>
  db
    .select({
      id: grantPlanItem.id,
      label: grantPlanItem.label,
      plannedCents: grantPlanItem.plannedCents,
    })
    .from(grantPlanItem)
    .where(eq(grantPlanItem.akteId, akteId))
    .orderBy(asc(grantPlanItem.position))
    .all();

const factsFor = (db: ReadDb, akteId: string, content: ReportContent) => {
  const notice = noticeOf(db, akteId);
  const allocations = allocationsOf(db, akteId, content.period);
  const confirmed = allocations.filter((row) => row.allocation.state === "bestaetigt");
  const payments = paymentsOf(db, akteId, confirmed);
  const funding = fundingOf(db, akteId, content.period);
  const figures = reportFigures(
    planOf(db, akteId),
    confirmed.map((row) => row.allocation),
    {
      grantedCents: notice.grantedCents,
      receivedCents: funding.reduce((sum, { amountCents }) => sum + amountCents, 0),
    },
  );
  const deviations = deviationsFor(
    figures,
    payments.map(({ fields }) => fields),
    { from: notice.periodFrom, to: notice.periodTo },
  );
  return {
    contained: {
      notice,
      figures,
      payments: payments.map(({ fields }) => fields),
      receiptList: receiptList(payments),
      deviations,
      lost: [
        ...payments.flatMap(({ lost }) => lost),
        ...funding.filter(({ missing }) => missing).map(({ id }) => id),
      ],
      unconfirmed: allocations
        .filter((row) => row.allocation.state === "vorschlag")
        .map((row) => row.allocation.id),
    },
    checks: payments.map(({ fields, checked, shared }) => ({ id: fields.id, checked, shared })),
  };
};

/** Everything a report shows or depends on, read fresh from the case, the payments and the plan. */
export const readReport = (db: ReadDb, obligationId: string) => {
  const row = db
    .select({ obligation, akte: { id: akte.id, name: akte.name, giver: akte.giver } })
    .from(obligation)
    .innerJoin(akte, eq(akte.id, obligation.akteId))
    .where(eq(obligation.id, obligationId))
    .get();
  if (!row) return null;
  const draft = db.select().from(report).where(eq(report.obligationId, obligationId)).get();
  const content = draft?.content ?? initialContent;
  const identity = db.select({ name: club.name }).from(club).where(eq(club.id, 1)).get();
  return {
    ...row,
    club: identity?.name ?? null,
    version: draft?.version ?? 1,
    approvalId: draft?.approvalId ?? null,
    content,
    ...factsFor(db, row.akte.id, content),
  };
};
export type ReportDraft = NonNullable<ReturnType<typeof readReport>>;

/** Exactly what an approval stands for. Any difference makes the approval lapse. */
export const reportMetadata = (
  { obligation: duty, akte, club, version, content, contained }: ReportDraft,
  from: string | null,
) => ({
  version,
  club,
  name: akte.name,
  giver: akte.giver,
  obligation: {
    id: duty.id,
    kind: duty.kind,
    title: duty.title,
    due: duty.due,
    source: duty.source,
    requirements: duty.requirements,
    includeReceipts: duty.includeReceipts,
    fulfilled: duty.fulfilledAt !== null,
  },
  ...content,
  explanations: currentExplanations(content.explanations, contained.deviations),
  ...contained,
  from: content.way?.kind === "email" ? from : null,
  files: duty.includeReceipts
    ? contained.receiptList.flatMap(({ position, receipt: file }) =>
        file?.type
          ? [
              {
                id: file.id,
                name: attachmentName(position, file.type),
                type: file.type,
                size: file.size,
                checksum: file.sha256,
              },
            ]
          : [],
      )
    : [],
});

export const reportHash = (draft: ReportDraft, from: string | null) =>
  hash(JSON.stringify(reportMetadata(draft, from)));

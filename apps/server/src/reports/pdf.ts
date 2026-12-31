import type { Deviation } from "@zuwendung/foerderung";
import { euro, type Paragraph, renderPdf } from "../dispatch/pdf.ts";
import type { ReportDraft, reportMetadata } from "./source.ts";

type Report = ReturnType<typeof reportMetadata>;
type Entry = ReportDraft["contained"]["receiptList"][number];

const kinds = {
  zwischenbericht: "Zwischenbericht",
  abschlussbericht: "Abschlussbericht",
  verwendungsnachweis: "Verwendungsnachweis",
  sonstiges: null,
} as const;

const unknown = "unklar";
const day = (date: string | null) => date?.split("-").reverse().join(".") ?? unknown;
const money = (cents: number | null) => (cents === null ? unknown : euro(cents));
const span = (from: string | null, to: string | null) =>
  from === null && to === null ? unknown : `${day(from)} bis ${day(to)}`;

const reportSpan = ({ from, to }: Report["period"]) => {
  if (from === null && to === null) return "alle Zahlungen";
  if (from === null) return `bis ${day(to)}`;
  return to === null ? `ab ${day(from)}` : span(from, to);
};

const head = (report: Report): Paragraph[] => [
  report.club ?? unknown,
  kinds[report.obligation.kind] ?? report.obligation.title,
  "",
  `Vorhaben: ${report.name}`,
  `Fördergeber: ${report.giver ?? unknown}`,
  `Aktenzeichen: ${report.notice.reference ?? unknown}`,
  `Bewilligung: ${money(report.notice.grantedCents)}, Bescheid vom ${day(report.notice.date)}`,
  `Projektzeitraum: ${span(report.notice.periodFrom, report.notice.periodTo)}`,
  `Berichtszeitraum: ${reportSpan(report.period)}`,
  "",
];

const proof = ({ figures }: Report): Paragraph[] => [
  "Zahlenmäßiger Nachweis",
  { label: "Position", values: ["Plan", "Ist", "Förderung", "Übrige"] },
  ...figures.positions.map((item) => ({
    label: item.label,
    values: [item.plannedCents, item.actualCents, item.fundedCents, item.otherCents].map(euro),
  })),
  {
    label: "Summe",
    values: [
      figures.plannedCents,
      figures.actualCents,
      figures.fundedCents,
      figures.otherCents,
    ].map(euro),
  },
  "Übrige: Eigen- und Drittmittel",
  "",
  { label: "Bewilligt", values: [money(figures.grantedCents)] },
  { label: "Erhalten", values: [euro(figures.receivedCents)] },
  { label: "Aus der Förderung ausgegeben", values: [euro(figures.fundedCents)] },
  { label: "Rest der erhaltenen Förderung", values: [euro(figures.restCents)] },
  "",
];

const describe = ({ code, id }: Deviation, { figures, payments }: Report) => {
  switch (code) {
    case "position_overspent":
      return `Position „${figures.positions.find((item) => item.id === id)?.label ?? unknown}“ überzogen`;
    case "outside_period": {
      const payment = payments.find((row) => row.id === id);
      return `Zahlung vom ${day(payment?.date ?? null)} an ${payment?.name ?? unknown} außerhalb des Projektzeitraums`;
    }
    case "grant_exceeded":
      return "Mehr ausgegeben als bewilligt";
  }
};

const explanations = (report: Report): Paragraph[] => {
  const rows = report.deviations.flatMap((deviation) => {
    const entry = report.explanations.find(({ key }) => key === deviation.key);
    return entry ? [`${describe(deviation, report)}: ${entry.text}`] : [];
  });
  return rows.length ? ["Erklärungen zu Abweichungen", ...rows, ""] : [];
};

const receiptLine = ({ position, reason, receipt }: Entry) =>
  receipt
    ? [
        `Beleg ${position}: ${receipt.kind || "Art unklar"}`,
        receipt.issuer || "Aussteller unklar",
        `Nummer ${receipt.number || unknown}`,
        `Datum ${day(receipt.date)}`,
        `Betrag ${money(receipt.amountCents)}`,
      ].join(", ")
    : `Beleg ${position}: kein Beleg, Grund: ${reason}`;

const receipts = ({ payments, receiptList }: Report): Paragraph[] => [
  "Belegliste",
  ...(payments.length
    ? [{ label: "Zahlung", values: ["Vorhaben", "Förderung"] }]
    : ["Keine Zahlungen im Berichtszeitraum."]),
  ...payments.map((payment) => {
    const { id, date, name, purpose, amountCents, paidCents, projectCents, fundedCents } = payment;
    const refund =
      amountCents === paidCents
        ? null
        : `${euro(amountCents)} abzüglich Erstattung ${euro(amountCents - paidCents)}`;
    const numbers = receiptList
      .filter(({ paymentIds }) => paymentIds.includes(id))
      .map(({ position }) => position);
    const proofOf = numbers.length ? `Beleg ${numbers.join(", ")}` : "Beleg fehlt";
    return {
      label: `${day(date)} ${[name, purpose, refund, proofOf].filter(Boolean).join(", ")}`,
      values: [euro(projectCents), euro(fundedCents)],
    };
  }),
  "",
  ...receiptList.map(receiptLine),
];

export const renderReport = (report: Report) =>
  renderPdf(`${report.obligation.title}: ${report.name}`, [
    ...head(report),
    ...report.texts.flatMap(({ heading, text }) => [heading, text, ""]),
    ...proof(report),
    ...explanations(report),
    ...receipts(report),
  ]);

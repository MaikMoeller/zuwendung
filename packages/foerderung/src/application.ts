export const maxFileBytes = 10_000_000;
export const maxApplicationBytes = 15_000_000;

export type Way =
  | { kind: "email"; recipient: string; subject: string; body: string }
  | { kind: "portal"; url: string }
  | { kind: "post" };

export type ApplicationText = {
  id: string;
  heading: string;
  instruction: string;
  text: string;
  limit: number | null;
};

export const costKinds = ["ausgabe", "foerderung", "eigenmittel", "drittmittel"] as const;
export type CostItem = { kind: (typeof costKinds)[number]; label: string; cents: number };
export type Application = {
  way: Way | null;
  texts: ApplicationText[];
  cost: { waived: boolean; items: CostItem[] };
  questions: {
    id: string;
    question: string;
    status: "offen" | "beantwortet" | "nicht_noetig";
    answer: string;
  }[];
};

export type OpenPoint =
  | {
      code:
        | "way_missing"
        | "way_incomplete"
        | "text_missing"
        | "cost_missing"
        | "cost_unbalanced"
        | "attachments_too_large";
    }
  | { code: "text_empty" | "text_too_long" | "question_open"; id: string }
  | { code: "pdf_unsupported"; character: string };

export const characterCount = (text: string) => [...text.replaceAll("\r\n", "\n")].length;
export const emailAddress = (value: string) =>
  value.length <= 254 &&
  /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(
    value,
  );
export const portalAddress = (value: string) => {
  const url = URL.parse(value);
  return Boolean(
    url && ["http:", "https:"].includes(url.protocol) && !url.username && !url.password,
  );
};

const complete = (way: Way) => {
  switch (way.kind) {
    case "email":
      return (
        emailAddress(way.recipient) &&
        Boolean(way.subject.trim() && way.body.trim()) &&
        !/[\r\n]/.test(way.subject)
      );
    case "portal":
      return portalAddress(way.url);
    case "post":
      return true;
  }
};

export const costTotals = (items: CostItem[]) => {
  const expenses = items.reduce(
    (sum, item) => (item.kind === "ausgabe" ? sum + BigInt(item.cents) : sum),
    0n,
  );
  const income = items.reduce(
    (sum, item) => (item.kind === "ausgabe" ? sum : sum + BigInt(item.cents)),
    0n,
  );
  return {
    expenses: String(expenses),
    income: String(income),
    balanced:
      expenses > 0n &&
      expenses === income &&
      items.some((item) => item.kind === "foerderung" && item.cents > 0),
  };
};

export const openPoints = (
  application: Application,
  { bytes, unsupported }: { bytes: number; unsupported: string[] },
) => {
  const { way, texts, cost, questions } = application;
  const points: OpenPoint[] = [];
  if (!way) points.push({ code: "way_missing" });
  else if (!complete(way)) points.push({ code: "way_incomplete" });
  if (!texts.length) points.push({ code: "text_missing" });
  for (const { id, text, limit } of texts) {
    if (!text.trim()) points.push({ code: "text_empty", id });
    if (limit !== null && characterCount(text) > limit) points.push({ code: "text_too_long", id });
  }
  for (const { id, status, answer } of questions)
    if (status === "offen" || !answer.trim()) points.push({ code: "question_open", id });
  if (!cost.items.length && !cost.waived) points.push({ code: "cost_missing" });
  if (cost.items.length && !costTotals(cost.items).balanced)
    points.push({ code: "cost_unbalanced" });
  if (bytes > maxApplicationBytes) points.push({ code: "attachments_too_large" });
  for (const character of unsupported) points.push({ code: "pdf_unsupported", character });
  return points;
};

export const applicationHints = (
  today: string,
  deadline: string | null,
  files: { id: string; validUntil: string | null }[],
) => [
  ...(deadline && deadline < today ? [{ code: "deadline_expired" as const }] : []),
  ...files.flatMap(({ id, validUntil }) =>
    validUntil && validUntil < today ? [{ code: "document_expired" as const, id }] : [],
  ),
];

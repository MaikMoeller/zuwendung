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

type Content = Pick<Application, "way" | "texts" | "questions">;

/** What an application and a report have in common before anything may be approved. */
export const contentPoints = ({ way, texts, questions }: Content) => {
  const wayPoints: OpenPoint[] = way
    ? complete(way)
      ? []
      : [{ code: "way_incomplete" }]
    : [{ code: "way_missing" }];
  const textPoints = texts.flatMap(({ id, text, limit }): OpenPoint[] => [
    ...(text.trim() ? [] : [{ code: "text_empty" as const, id }]),
    ...(limit !== null && characterCount(text) > limit
      ? [{ code: "text_too_long" as const, id }]
      : []),
  ]);
  const questionPoints = questions
    .filter(({ status, answer }) => status === "offen" || !answer.trim())
    .map(({ id }): OpenPoint => ({ code: "question_open", id }));
  return [
    ...wayPoints,
    ...(texts.length ? [] : [{ code: "text_missing" as const }]),
    ...textPoints,
    ...questionPoints,
  ];
};

export type DocumentState = { bytes: number; unsupported: string[] };
export const documentPoints = ({ bytes, unsupported }: DocumentState): OpenPoint[] => [
  ...(bytes > maxApplicationBytes ? [{ code: "attachments_too_large" as const }] : []),
  ...unsupported.map((character) => ({ code: "pdf_unsupported" as const, character })),
];

export const openPoints = (application: Application, document: DocumentState): OpenPoint[] => {
  const { items, waived } = application.cost;
  return [
    ...contentPoints(application),
    ...(items.length || waived ? [] : [{ code: "cost_missing" as const }]),
    ...(items.length && !costTotals(items).balanced ? [{ code: "cost_unbalanced" as const }] : []),
    ...documentPoints(document),
  ];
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

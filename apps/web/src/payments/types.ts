export type Role = "ausgabe" | "foerderung" | "erstattung";
export type Payment = {
  id: string;
  year: number;
  number: string;
  date: string;
  role: Role;
  amountCents: number;
  name: string;
  purpose: string;
  account: string;
  checked: boolean;
  hint: string;
  akteId: string | null;
  refundOf: string | null;
  missing: boolean;
  version: number;
  noReceiptReason: string | null;
  noReceiptBy: string | null;
};
export type Expense = Payment & {
  paidCents: number;
  availableCents: number;
  documented: boolean;
  allocated: boolean;
};
export type Receipt = {
  id: string;
  sha256: string;
  listName: string | null;
  date: string | null;
  kind: string | null;
  issuer: string | null;
  number: string | null;
  amountCents: number | null;
  match: string | null;
  hint: string;
  name: string | null;
  type: string | null;
  size: number | null;
  source: "liste" | "hand";
};
export type ExpenseDetail = {
  payment: Payment;
  documented: boolean;
  usage: { paidCents: number; fundedCents: number; projectCents: number };
  refunds: Payment[];
  allocations: {
    id: string;
    akteId: string;
    projectCents: number;
    fundedCents: number;
    state: "vorschlag" | "bestaetigt";
  }[];
  receipts: Receipt[];
};
export type Row = {
  number: string;
  date: string;
  name: string;
  purpose: string;
  amountCents: number;
  id: string | null;
  role: { role: Role; akteId: string | null; refundOf: string | null } | null;
  state: "new" | "changed" | "unchanged";
  requiresConfirmation: boolean;
  blocked: string | null;
};
export type Preview = {
  checksum: string;
  year: number;
  skipped: number;
  rows: Row[];
  missing: { number: string; id: string; kept: boolean }[];
};
export type ImportResult = {
  year: number;
  skipped: number;
  imported: number;
  blocked: { number: string; reason: string }[];
};
export type CaseChoice = { id: string; name: string; status: string };

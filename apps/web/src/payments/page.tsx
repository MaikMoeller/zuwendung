import { useBlocker } from "@tanstack/solid-router";
import { flush, untrack } from "solid-js";
import { createInputs } from "../antrag/field.ts";
import { LeftInputs, OutdatedNotice } from "../antrag/form-state.tsx";
import { createState } from "../antrag/state.ts";
import { api } from "../api.ts";
import type { Work } from "../deadlines/work.ts";
import { listRecords } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { ExpensesSection, type Filters } from "./expenses.tsx";
import { ImportSection } from "./import.tsx";
import type { CaseChoice, Expense } from "./types.ts";
import { UploadSection } from "./upload.tsx";

export type PaymentsData = { expenses: Expense[]; cases: CaseChoice[] };

export const loadPayments = async (): Promise<PaymentsData> => {
  const [result, cases] = await Promise.all([
    api<{ expenses: Expense[] }>("/zahlungen/ausgaben"),
    listRecords("akten"),
  ]);
  if (!result.ok) throw new Error("Expenses unavailable");
  return { expenses: result.data.expenses, cases: cases.rows };
};

const createPaymentsWork = (loaded: () => PaymentsData) => {
  const inputs = createInputs();
  const { data, outdated, reload } = createState(loaded, loadPayments, () => inputs.remember());
  const work: Work = {
    akteId: "",
    base: "",
    inputs,
    reload: async (settle) => {
      const current = await reload(settle);
      flush();
      return current;
    },
    outdated,
  };
  useBlocker({
    shouldBlockFn: ({ current, next }) =>
      current.pathname !== next.pathname &&
      untrack(inputs.unsaved) &&
      !window.confirm(m.leave_confirm()),
    enableBeforeUnload: () => untrack(inputs.unsaved),
  });
  return { work, data };
};

export const PaymentsPage = (props: {
  loaded: PaymentsData;
  filters: Filters;
  filter: (next: Filters) => void;
}) => {
  const { work, data } = createPaymentsWork(() => props.loaded);
  return (
    <>
      <h1 id="zahlungen" tabindex={-1}>
        {m.payments_title()}
      </h1>
      <OutdatedNotice app={work} focusId="zahlungen" />
      <LeftInputs app={work} focusId="zahlungen" />
      <ImportSection work={work} expenses={data().expenses} cases={data().cases} />
      <UploadSection work={work} expenses={data().expenses} />
      <ExpensesSection
        work={work}
        expenses={data().expenses}
        cases={data().cases}
        filters={props.filters}
        filter={props.filter}
      />
    </>
  );
};

import { Link } from "@tanstack/solid-router";
import {
  Button,
  controlClass,
  formClass,
  hintClass,
  labelClass,
  linkClass,
  typedTextClass,
} from "@zuwendung/ui";
import { createEffect, For, Show, untrack } from "solid-js";
import { uploadError } from "../antrag/action.ts";
import { createField, sameTrimmed } from "../antrag/field.ts";
import { FormState, OutdatedNotice } from "../antrag/form-state.tsx";
import { busyState, Messages, sizeLabel } from "../antrag/parts.tsx";
import { createState } from "../antrag/state.ts";
import { api } from "../api.ts";
import { createWorkAction, type Work, type WorkAction } from "../deadlines/work.ts";
import { ask } from "../frame/ask.tsx";
import { dateLabel, eurosLabel } from "../funding.ts";
import { moneyLabel } from "../money.ts";
import { m } from "../paraglide/messages.js";
import { receiptAccept, uploadReceipts, usableReceipt } from "./files.ts";
import type { CaseChoice, Expense, ExpenseDetail, Receipt } from "./types.ts";

export const loadDetail = async (id: string) => {
  const result = await api<ExpenseDetail>(`/zahlungen/ausgaben/${encodeURIComponent(id)}`);
  if (result.ok) return result.data;
  throw new Error("Expense unavailable");
};

/** A change to the expense shows up in its details and in the list behind them. */
const createDetail = (work: Work, initial: () => ExpenseDetail, listed: () => unknown) => {
  const id = untrack(() => initial().payment.id);
  const { data, outdated, reload } = createState(
    initial,
    () => loadDetail(id),
    work.inputs.remember,
  );
  const own: Work = {
    ...work,
    reload: async (settle) => {
      const [first, second] = [await reload(settle), await work.reload()];
      return first && second;
    },
    outdated: () => outdated() || work.outdated(),
  };
  // Something elsewhere on the page changed the list, for example an upload.
  createEffect(listed, (_, previous) => {
    if (previous !== undefined) void reload();
  });
  return { own, data, outdated };
};

const ReceiptItem = (props: {
  work: Work;
  payment: ExpenseDetail["payment"];
  receipt: Receipt;
  action: WorkAction;
}) => {
  const name = () => props.receipt.name ?? props.receipt.listName ?? m.unknown();
  const facts = () =>
    [
      props.receipt.date && dateLabel(props.receipt.date),
      props.receipt.kind,
      props.receipt.issuer,
      props.receipt.number,
      props.receipt.amountCents === null ? null : moneyLabel(props.receipt.amountCents),
      props.receipt.size === null ? null : sizeLabel(props.receipt.size),
      props.receipt.match,
      props.receipt.hint,
    ]
      .filter(Boolean)
      .join(", ");
  const unlink = async () => {
    if (!(await ask(m.receipt_unlink_confirm({ name: name() }), m.unlink_action()))) return;
    await props.action.send(
      `/zahlungen/buchungen/${encodeURIComponent(props.payment.id)}/belege/${encodeURIComponent(props.receipt.id)}`,
      "DELETE",
      { version: props.payment.version },
    );
  };
  return (
    <li class={typedTextClass}>
      <div>
        <Show when={props.receipt.size !== null} fallback={<span>{name()}</span>}>
          <a
            class={linkClass}
            href={`/api/zahlungen/belege/${encodeURIComponent(props.receipt.id)}/datei`}
            download
          >
            {name()}
          </a>
        </Show>
        <p class={hintClass}>{facts()}</p>
        <Show when={props.receipt.size === null}>
          <p class={hintClass}>{m.receipt_file_missing()}</p>
        </Show>
      </div>
      <Button aria-disabled={busyState(props.action)} onClick={() => void unlink()}>
        {m.receipt_unlink({ name: name() })}
      </Button>
    </li>
  );
};

const AddReceipt = (props: { work: Work; paymentId: string; action: WorkAction }) => {
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const file = form.querySelector<HTMLInputElement>('input[type="file"]')?.files?.[0];
    if (!file || !usableReceipt(file)) return void props.action.setError(m.receipt_rejected());
    await props.action.run(async () => {
      const result = await uploadReceipts([{ file, paymentId: props.paymentId }]);
      if (result.error) {
        await props.work.reload();
        props.action.setError(uploadError(result.error));
        return false;
      }
      form.reset();
      if (!(await props.work.reload())) {
        props.action.setError(m.saved_not_loaded());
        return false;
      }
      props.action.setNotice(m.saved());
      return true;
    });
  };
  return (
    <form class={formClass} onSubmit={submit}>
      <label class={labelClass}>
        {m.receipt_add()}
        <input class={controlClass} type="file" required accept={receiptAccept} />
      </label>
      <Button type="submit" aria-disabled={busyState(props.action)}>
        {m.receipt_add_save()}
      </Button>
    </form>
  );
};

const NoReceipt = (props: {
  work: Work;
  payment: ExpenseDetail["payment"];
  action: WorkAction;
}) => {
  const label = untrack(() => `${props.payment.number}: ${m.no_receipt_reason()}`);
  const reason = props.work.inputs.track(
    label,
    createField(() => props.payment.noReceiptReason ?? "", sameTrimmed),
  );
  const send = (value: string | null) => {
    const sent = reason.value();
    return props.action.send(
      `/zahlungen/ausgaben/${encodeURIComponent(props.payment.id)}/begruendung`,
      "PUT",
      { version: props.payment.version, reason: value },
      { conflict: reason.conflict, settle: () => reason.settle(sent) },
    );
  };
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    void send(reason.value().trim() || null);
  };
  return (
    <form class={formClass} onSubmit={submit}>
      <label class={labelClass}>
        {m.no_receipt_reason()}
        <textarea
          class={controlClass}
          rows={2}
          maxlength={2000}
          value={reason.value()}
          onInput={(event) => reason.set(event.currentTarget.value)}
        />
      </label>
      <Show when={props.payment.noReceiptBy}>
        {(by) => <p class={hintClass}>{m.no_receipt_by({ name: by() })}</p>}
      </Show>
      <FormState
        focusId={`ausgabe-${props.payment.id}`}
        entries={[
          {
            label: m.no_receipt_reason(),
            field: reason,
            stored: () => props.payment.noReceiptReason ?? "",
          },
        ]}
      />
      <Button type="submit" aria-disabled={busyState(props.action)}>
        {m.no_receipt_save()}
      </Button>
    </form>
  );
};

export const Detail = (props: {
  work: Work;
  initial: ExpenseDetail;
  /** The row of the list. A new one means the page was loaded again. */
  listed: Expense;
  cases: CaseChoice[];
}) => {
  const { own, data, outdated } = createDetail(
    props.work,
    () => props.initial,
    () => props.listed,
  );
  const action = createWorkAction(own);
  const caseName = (id: string) =>
    props.cases.find((entry) => entry.id === id)?.name ?? m.unknown();
  return (
    <>
      <OutdatedNotice app={{ ...own, outdated }} focusId={`ausgabe-${data().payment.id}`} />
      <p>
        {m.expense_usage({
          paid: eurosLabel(data().usage.paidCents),
          project: eurosLabel(data().usage.projectCents),
          funded: eurosLabel(data().usage.fundedCents),
        })}
      </p>
      <Show when={data().refunds.length}>
        <ul>
          <For each={data().refunds} keyed={(refund) => refund.id}>
            {(refund) => (
              <li>
                {m.expense_refund({
                  date: dateLabel(refund().date),
                  amount: moneyLabel(refund().amountCents),
                })}
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={data().allocations.length}>
        <ul>
          <For each={data().allocations} keyed={(allocation) => allocation.id}>
            {(allocation) => (
              <li class={typedTextClass}>
                <Link class={linkClass} to="/akten/$id" params={{ id: allocation().akteId }}>
                  {caseName(allocation().akteId)}
                </Link>
                {": "}
                {m.allocation_amounts({
                  project: eurosLabel(allocation().projectCents),
                  funded: eurosLabel(allocation().fundedCents),
                })}
                {", "}
                {allocation().state === "vorschlag"
                  ? m.allocation_state_proposed()
                  : m.allocation_state_confirmed()}
              </li>
            )}
          </For>
        </ul>
      </Show>
      <h4 class="font-semibold wrap-anywhere">{m.receipts_title()}</h4>
      <Show when={data().receipts.length} fallback={<p>{m.receipts_none()}</p>}>
        <ul class="divide-y divide-border rounded-lg border border-border *:flex *:flex-wrap *:items-center *:justify-between *:gap-3 *:px-4 *:py-3 *:wrap-anywhere">
          <For each={data().receipts} keyed={(receipt) => receipt.id}>
            {(receipt) => (
              <ReceiptItem
                work={own}
                payment={data().payment}
                receipt={receipt()}
                action={action}
              />
            )}
          </For>
        </ul>
      </Show>
      <AddReceipt work={own} paymentId={data().payment.id} action={action} />
      <NoReceipt work={own} payment={data().payment} action={action} />
      <Messages action={action} />
    </>
  );
};

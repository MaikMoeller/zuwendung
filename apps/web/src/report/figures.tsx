import { factsClass, hintClass, typedTextClass } from "@zuwendung/ui";
import { For, Show } from "solid-js";
import { dateLabel, eurosLabel } from "../funding.ts";
import { moneyLabel } from "../money.ts";
import { m } from "../paraglide/messages.js";
import type { Figures, ReceiptRow, ReportPaymentRow } from "./types.ts";

export const paymentName = (payment: { number: string; year: number; date: string }) =>
  m.payment_name({
    number: payment.number,
    year: String(payment.year),
    date: dateLabel(payment.date),
  });

/** Plan and actual per position, then the totals against the notice. */
export const FiguresList = (props: { figures: Figures }) => (
  <>
    <Show when={props.figures.positions.length} fallback={<p>{m.plan_empty()}</p>}>
      <ul class="divide-y divide-border rounded-lg border border-border *:flex *:flex-wrap *:items-center *:justify-between *:gap-3 *:px-4 *:py-3 *:wrap-anywhere">
        <For each={props.figures.positions} keyed={(item) => item.id}>
          {(item) => (
            <li class={typedTextClass}>
              <strong>{item().label}</strong>
              <span>
                {m.figure_position({
                  planned: eurosLabel(item().plannedCents),
                  actual: eurosLabel(item().actualCents),
                  funded: eurosLabel(item().fundedCents),
                  other: moneyLabel(item().otherCents),
                })}
              </span>
            </li>
          )}
        </For>
      </ul>
    </Show>
    <dl class={factsClass}>
      <div>
        <dt>{m.figure_planned()}</dt>
        <dd>{eurosLabel(props.figures.plannedCents)}</dd>
      </div>
      <div>
        <dt>{m.figure_actual()}</dt>
        <dd>{eurosLabel(props.figures.actualCents)}</dd>
      </div>
      <div>
        <dt>{m.figure_funded()}</dt>
        <dd>{eurosLabel(props.figures.fundedCents)}</dd>
      </div>
      <div>
        <dt>{m.figure_other()}</dt>
        <dd>{moneyLabel(props.figures.otherCents)}</dd>
      </div>
      <div>
        <dt>{m.notice_granted()}</dt>
        <dd>
          {props.figures.grantedCents === null
            ? m.unknown()
            : eurosLabel(props.figures.grantedCents)}
        </dd>
      </div>
      <div>
        <dt>{m.figure_received()}</dt>
        <dd>{moneyLabel(props.figures.receivedCents)}</dd>
      </div>
      <div>
        <dt>{m.figure_rest()}</dt>
        <dd>{moneyLabel(props.figures.restCents)}</dd>
      </div>
    </dl>
  </>
);

export const ReceiptList = (props: { entries: ReceiptRow[]; payments: ReportPaymentRow[] }) => {
  const booked = (ids: string[]) =>
    props.payments
      .filter((payment) => ids.includes(payment.id))
      .map(paymentName)
      .join("; ");
  const described = (entry: ReceiptRow) => {
    const file = entry.receipt;
    if (!file) return m.receipt_none_reason({ reason: entry.reason ?? "" });
    return [
      file.kind,
      file.issuer,
      file.number,
      file.date && dateLabel(file.date),
      file.amountCents === null ? null : moneyLabel(file.amountCents),
    ]
      .filter(Boolean)
      .join(", ");
  };
  return (
    <Show when={props.entries.length} fallback={<p>{m.receipts_none()}</p>}>
      <ul class="divide-y divide-border rounded-lg border border-border *:flex *:flex-wrap *:items-center *:justify-between *:gap-3 *:px-4 *:py-3 *:wrap-anywhere">
        <For each={props.entries} keyed={(entry) => entry.position}>
          {(entry) => (
            <li class={typedTextClass}>
              <strong>{m.receipt_position({ number: entry().position })}</strong>
              <span>{described(entry()) || m.unknown()}</span>
              <span class={hintClass}>{booked(entry().paymentIds)}</span>
            </li>
          )}
        </For>
      </ul>
    </Show>
  );
};

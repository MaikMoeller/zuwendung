import { createSignal, For, Show } from "solid-js";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work, type WorkAction } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { eurosLabel } from "../funding.ts";
import { moneyLabel } from "../money.ts";
import { m } from "../paraglide/messages.js";
import { expenseLabel } from "../payments/label.ts";
import { AllocationForm } from "./allocation-form.tsx";
import type { Allocation, Granted } from "./types.ts";

type Props = { work: Work; granted: Granted; allocation: Allocation; action: WorkAction };

const Item = (props: Props) => {
  const [editing, setEditing] = createSignal(false);
  const heading = () => `allocation-${props.allocation.id}`;
  const path = () => `/zuordnungen/${encodeURIComponent(props.allocation.id)}`;
  const expense = () =>
    props.granted.expenses.find((entry) => entry.id === props.allocation.paymentId);
  const name = () => {
    const found = expense();
    return found ? expenseLabel(found) : m.payment_unnamed();
  };
  const item = () =>
    props.granted.plan.items.find((entry) => entry.id === props.allocation.itemId)?.label ?? "";
  const proposal = () => props.allocation.state === "vorschlag";
  const confirm = async () => {
    const target = heading();
    const body = { version: props.allocation.version };
    if (await props.action.send(`${path()}/bestaetigung`, "PUT", body)) focus(target);
  };
  const remove = async () => {
    const question = proposal() ? m.allocation_reject_confirm : m.allocation_remove_confirm;
    if (!window.confirm(question({ name: name() }))) return;
    const body = { version: props.allocation.version };
    if (await props.action.send(path(), "DELETE", body)) focus("zuordnungen");
  };
  return (
    <li class="entry">
      <h3 id={heading()} tabindex={-1} class="record-text">
        {name()} · {item()}
      </h3>
      <p>
        <strong>
          {proposal() ? m.allocation_state_proposed() : m.allocation_state_confirmed()}
        </strong>
        <Show when={props.allocation.accessName}>
          {(access) => <> · {m.allocation_by_access({ name: access() })}</>}
        </Show>
      </p>
      <p>
        {m.allocation_amounts({
          project: eurosLabel(props.allocation.projectCents),
          funded: eurosLabel(props.allocation.fundedCents),
        })}
      </p>
      <Show when={expense()}>
        {(found) => (
          <p class="hint">
            {m.expense_available()} {moneyLabel(found().availableCents)}
          </p>
        )}
      </Show>
      <Show when={props.allocation.note}>
        <p class="record-text">{props.allocation.note}</p>
      </Show>
      <Show
        when={editing()}
        fallback={
          <div class="record-actions">
            <Show when={proposal()}>
              <button
                type="button"
                aria-disabled={busyState(props.action)}
                onClick={() => void confirm()}
              >
                {m.allocation_confirm({ name: name() })}
              </button>
            </Show>
            <button
              type="button"
              id={`allocation-edit-${props.allocation.id}`}
              onClick={() => setEditing(true)}
            >
              {proposal()
                ? m.allocation_correct({ name: name() })
                : m.entry_edit_name({ name: name() })}
            </button>
            <button
              type="button"
              aria-disabled={busyState(props.action)}
              onClick={() => void remove()}
            >
              {proposal()
                ? m.allocation_reject({ name: name() })
                : m.entry_remove({ name: name() })}
            </button>
          </div>
        }
      >
        <AllocationForm
          work={props.work}
          granted={props.granted}
          allocation={props.allocation}
          close={() => setEditing(false)}
        />
      </Show>
    </li>
  );
};

export const AllocationsSection = (props: { work: Work; granted: Granted }) => {
  const action = createWorkAction(props.work);
  // Proposals wait for a person, so they come first.
  const sorted = () =>
    [...props.granted.allocations].sort(
      (first, second) => Number(second.state === "vorschlag") - Number(first.state === "vorschlag"),
    );
  return (
    <Section id="zuordnungen" title={m.allocations_title()}>
      <Show when={sorted().length} fallback={<p>{m.allocations_empty()}</p>}>
        <ul class="entry-list">
          <For each={sorted()} keyed={(allocation) => allocation.id}>
            {(allocation) => (
              <Item
                work={props.work}
                granted={props.granted}
                allocation={allocation()}
                action={action}
              />
            )}
          </For>
        </ul>
      </Show>
      <Messages action={action} />
      <h3>{m.allocation_new()}</h3>
      <Show
        when={props.granted.plan.items.length && props.granted.expenses.length}
        fallback={<p>{m.allocation_needs()}</p>}
      >
        <AllocationForm work={props.work} granted={props.granted} />
      </Show>
    </Section>
  );
};

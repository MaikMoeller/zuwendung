import { actionsClass, Button, controlClass, formClass, labelClass } from "@zuwendung/ui";
import { For, Show, untrack } from "solid-js";
import { euroToCents } from "../../../../packages/foerderung/src/fields.ts";
import { createField, createForm, sameTrimmed } from "../antrag/field.ts";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages } from "../antrag/parts.tsx";
import { sameAmount } from "../deadlines/model.ts";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { germanEuros } from "../funding.ts";
import { moneyLabel } from "../money.ts";
import { m } from "../paraglide/messages.js";
import { expenseLabel } from "../payments/label.ts";
import type { Allocation, Granted } from "./types.ts";

type Props = {
  work: Work;
  granted: Granted;
  /** Missing for a new allocation. */
  allocation?: Allocation;
  close?: () => void;
};

const createAllocationForm = (props: Props) => {
  const current = () => props.allocation;
  const name = untrack(() => (props.allocation ? m.allocation_one() : m.allocation_new()));
  const stored = {
    paymentId: () => current()?.paymentId ?? "",
    itemId: () => current()?.itemId ?? "",
    project: () => germanEuros(current()?.projectCents),
    funded: () => germanEuros(current()?.fundedCents),
    note: () => current()?.note ?? "",
  };
  const labels = {
    paymentId: m.allocation_expense,
    itemId: m.allocation_item,
    project: m.allocation_project,
    funded: m.allocation_funded,
    note: m.entry_note,
  };
  const option = (key: "paymentId" | "itemId", value: string) =>
    untrack(() => {
      if (key === "itemId")
        return props.granted.plan.items.find((item) => item.id === value)?.label ?? "";
      const expense = props.granted.expenses.find((entry) => entry.id === value);
      return expense ? expenseLabel(expense) : "";
    });
  const field = (key: keyof typeof stored) =>
    props.work.inputs.track(
      `${name}: ${labels[key]()}`,
      createField<string>(
        stored[key],
        key === "project" || key === "funded" ? sameAmount : sameTrimmed,
        key === "paymentId" || key === "itemId" ? (value) => option(key, value) : undefined,
      ),
    );
  const form = createForm({
    paymentId: field("paymentId"),
    itemId: field("itemId"),
    project: field("project"),
    funded: field("funded"),
    note: field("note"),
  });
  const states = () =>
    (Object.keys(stored) as (keyof typeof stored)[]).map((key) => ({
      label: labels[key](),
      field: form.fields[key],
      stored: () =>
        key === "paymentId" || key === "itemId" ? option(key, stored[key]()) : stored[key](),
    }));
  return { form, states };
};

/** What to send, or null if an amount is unreadable or the share exceeds the amount. */
const body = (values: Record<"itemId" | "project" | "funded" | "note", string>) => {
  const projectCents = euroToCents(values.project);
  const fundedCents = euroToCents(values.funded);
  if (projectCents === null || fundedCents === null) return null;
  if (projectCents <= 0 || fundedCents > projectCents) return null;
  return { itemId: values.itemId, projectCents, fundedCents, note: values.note };
};

const AllocationFields = (props: {
  granted: Granted;
  fixed: boolean;
  fields: ReturnType<typeof createAllocationForm>["form"]["fields"];
}) => (
  <>
    <Show when={!props.fixed}>
      <label class={labelClass}>
        {m.allocation_expense()}
        <select
          class={controlClass}
          required
          value={props.fields.paymentId.value()}
          onChange={(event) => props.fields.paymentId.set(event.currentTarget.value)}
        >
          <option value="">{m.choose()}</option>
          <For each={props.granted.expenses} keyed={(expense) => expense.id}>
            {(expense) => (
              <option value={expense().id}>
                {expenseLabel(expense())}, {m.expense_available()}{" "}
                {moneyLabel(expense().availableCents)}
              </option>
            )}
          </For>
        </select>
      </label>
    </Show>
    <label class={labelClass}>
      {m.allocation_item()}
      <select
        class={controlClass}
        required
        value={props.fields.itemId.value()}
        onChange={(event) => props.fields.itemId.set(event.currentTarget.value)}
      >
        <option value="">{m.choose()}</option>
        <For each={props.granted.plan.items} keyed={(item) => item.id}>
          {(item) => <option value={item().id}>{item().label}</option>}
        </For>
      </select>
    </label>
    <label class={labelClass}>
      {m.allocation_project()}
      <input
        class={controlClass}
        required
        inputmode="decimal"
        value={props.fields.project.value()}
        onInput={(event) => props.fields.project.set(event.currentTarget.value)}
      />
    </label>
    <label class={labelClass}>
      {m.allocation_funded()}
      <input
        class={controlClass}
        required
        inputmode="decimal"
        value={props.fields.funded.value()}
        onInput={(event) => props.fields.funded.set(event.currentTarget.value)}
      />
    </label>
    <label class={labelClass}>
      {m.entry_note()}
      <textarea
        class={controlClass}
        rows={2}
        maxlength={2000}
        value={props.fields.note.value()}
        onInput={(event) => props.fields.note.set(event.currentTarget.value)}
      />
    </label>
  </>
);

export const AllocationForm = (props: Props) => {
  const action = createWorkAction(props.work);
  const { form, states } = createAllocationForm(props);
  const target = () => (props.allocation ? `allocation-${props.allocation.id}` : "zuordnungen");
  const proposal = () => props.allocation?.state === "vorschlag";
  const save = async (confirm: boolean) => {
    const sent = form.values();
    const values = body(sent);
    if (!values) {
      action.setNotice("");
      return void action.setError(m.allocation_amount_error());
    }
    const settle = () => form.settle(sent);
    const current = props.allocation;
    const path = current ? `/zuordnungen/${encodeURIComponent(current.id)}` : "/zuordnungen";
    const options = { conflict: form.conflict, settle };
    const saved = !current
      ? await action.send(
          path,
          "POST",
          { ...values, paymentId: sent.paymentId },
          { ...options, creating: true },
        )
      : confirm
        ? await action.send(
            `${path}/bestaetigung`,
            "PUT",
            { version: current.version, correction: values },
            options,
          )
        : await action.send(path, "PUT", { ...values, version: current.version }, options);
    if (!saved || !props.close || states().some(({ field }) => field.dirty())) return;
    const next = target();
    props.close();
    focus(next);
  };
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    const confirm = (event.submitter as HTMLButtonElement | null)?.value === "confirm";
    void save(confirm);
  };
  const cancel = () => {
    const next = `allocation-edit-${props.allocation?.id}`;
    form.discard();
    props.close?.();
    focus(next);
  };
  return (
    <form
      class={formClass}
      onSubmit={submit}
      aria-label={props.allocation ? m.allocation_edit() : m.allocation_new()}
    >
      <AllocationFields
        granted={props.granted}
        fixed={Boolean(props.allocation)}
        fields={form.fields}
      />
      <FormState focusId={target()} entries={states()} />
      <div class={actionsClass}>
        <Button type="submit" aria-disabled={busyState(action)}>
          {props.allocation ? m.allocation_save() : m.allocation_propose()}
        </Button>
        <Show when={proposal()}>
          <Button type="submit" value="confirm" aria-disabled={busyState(action)}>
            {m.allocation_save_confirm()}
          </Button>
        </Show>
        <Show when={props.close}>
          <Button onClick={cancel}>{m.cancel()}</Button>
        </Show>
      </div>
      <Messages action={action} />
    </form>
  );
};

import {
  actionsClass,
  Button,
  controlClass,
  formClass,
  hintClass,
  labelClass,
  typedTextClass,
} from "@zuwendung/ui";
import { createSignal, For, Show } from "solid-js";
import { createAction, uploadError } from "../antrag/action.ts";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import type { Work } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { m } from "../paraglide/messages.js";
import { receiptAccept, type Upload, uploadReceipts, usableReceipt } from "./files.ts";
import { expenseLabel } from "./label.ts";
import type { Expense } from "./types.ts";

type Unknown = { key: number; file: File; paymentId: string };

const createUpload = (work: Work) => {
  const action = createAction();
  const [unknown, setUnknown] = createSignal<Unknown[]>([]);
  // A file without a booking is not stored, so leaving would lose the selection.
  work.inputs.track(m.receipts_unknown_title(), {
    dirty: () => unknown().length > 0,
    typed: () => null,
    discard: () => {
      setUnknown([]);
    },
  });
  const state = { key: 0 };
  const store = (uploads: Upload[], keep: Unknown[], settle: () => void) =>
    action.run(async () => {
      const result = await uploadReceipts(uploads);
      const open = result.unknown.map((file) => ({ key: ++state.key, file, paymentId: "" }));
      if (result.error) {
        await work.reload();
        action.setError(uploadError(result.error));
        return false;
      }
      setUnknown([...keep, ...open]);
      settle();
      if (!(await work.reload())) {
        action.setError(m.saved_not_loaded());
        return false;
      }
      action.setNotice(m.receipts_stored({ count: result.stored }));
      if (open.length) focus("unbekannt");
      return true;
    });
  return { action, unknown, setUnknown, store };
};

const UnknownFiles = (props: { upload: ReturnType<typeof createUpload>; expenses: Expense[] }) => {
  const choose = (key: number, paymentId: string) =>
    props.upload.setUnknown((list) =>
      list.map((entry) => (entry.key === key ? { ...entry, paymentId } : entry)),
    );
  const link = async (event: SubmitEvent) => {
    event.preventDefault();
    const list = props.upload.unknown();
    const linked = list.filter((entry) => entry.paymentId);
    if (!linked.length) return void props.upload.action.setError(m.receipts_choose_booking());
    await props.upload.store(
      linked,
      list.filter((entry) => !entry.paymentId),
      () => {},
    );
  };
  return (
    <form class={formClass} onSubmit={link} aria-labelledby="unbekannt">
      <h3 class="font-semibold wrap-anywhere" id="unbekannt" tabindex={-1}>
        {m.receipts_unknown_title()}
      </h3>
      <p class={hintClass}>{m.receipts_unknown_hint()}</p>
      <For each={props.upload.unknown()} keyed={(entry) => entry.key}>
        {(entry) => (
          <label class={typedTextClass}>
            {m.receipts_booking_for({ name: entry().file.name })}
            <select
              class={controlClass}
              value={entry().paymentId}
              onChange={(event) => choose(entry().key, event.currentTarget.value)}
            >
              <option value="">{m.choose()}</option>
              <For each={props.expenses} keyed={(expense) => expense.id}>
                {(expense) => <option value={expense().id}>{expenseLabel(expense())}</option>}
              </For>
            </select>
          </label>
        )}
      </For>
      <div class={actionsClass}>
        <Button type="submit" aria-disabled={busyState(props.upload.action)}>
          {m.receipts_link()}
        </Button>
        <Button onClick={() => props.upload.setUnknown([])}>{m.receipts_discard()}</Button>
      </div>
    </form>
  );
};

export const UploadSection = (props: { work: Work; expenses: Expense[] }) => {
  const upload = createUpload(props.work);
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const files = [...(form.querySelector<HTMLInputElement>('input[type="file"]')?.files ?? [])];
    if (!files.length || !files.every(usableReceipt)) {
      upload.action.setNotice("");
      return void upload.action.setError(m.receipt_rejected());
    }
    await upload.store(
      files.map((file) => ({ file })),
      [],
      () => form.reset(),
    );
  };
  return (
    <Section id="belege" title={m.receipts_title()}>
      <form class={formClass} onSubmit={submit}>
        <label class={labelClass}>
          {m.receipts_files()}
          <input
            class={controlClass}
            type="file"
            multiple
            required
            accept={receiptAccept}
            aria-describedby="belege-hint"
          />
        </label>
        <p class={hintClass} id="belege-hint">
          {m.receipt_hint()}
        </p>
        <Button type="submit" aria-disabled={busyState(upload.action)}>
          {m.receipts_upload()}
        </Button>
      </form>
      <Show when={upload.unknown().length}>
        <UnknownFiles upload={upload} expenses={props.expenses} />
      </Show>
      <Messages action={upload.action} />
    </Section>
  );
};

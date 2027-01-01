import {
  actionsClass,
  Button,
  formClass,
  hintClass,
  SaveButton,
  SelectField,
  TextField,
} from "@zuwendung/ui";
import { Upload as UploadIcon } from "lucide";
import { createSignal, For, Show } from "solid-js";
import { createAction, uploadError } from "../antrag/action.ts";
import { Messages, Section } from "../antrag/parts.tsx";
import type { Work } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { OpenForm } from "../frame/opened.tsx";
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
  const discard = async () => {
    if (
      props.upload.action.busy() ||
      !(await ask(m.receipts_discard_confirm(), m.discard_action()))
    )
      return;
    props.upload.setUnknown([]);
    focus("open-receipt-upload");
  };
  const link = async (event: SubmitEvent) => {
    event.preventDefault();
    const list = props.upload.unknown();
    const linked = list.filter((entry) => entry.paymentId);
    if (!linked.length) return void props.upload.action.setError(m.receipts_choose_booking());
    const done = await props.upload.store(
      linked,
      list.filter((entry) => !entry.paymentId),
      () => {},
    );
    if (done) focus(props.upload.unknown().length ? "unbekannt" : "open-receipt-upload");
  };
  return (
    <form class={formClass} onSubmit={link} aria-labelledby="unbekannt">
      <h3 class="font-semibold wrap-anywhere" id="unbekannt" tabindex={-1}>
        {m.receipts_unknown_title()}
      </h3>
      <p class={hintClass}>{m.receipts_unknown_hint()}</p>
      <For each={props.upload.unknown()} keyed={(entry) => entry.key}>
        {(entry) => (
          <SelectField
            label={m.receipts_booking_for({ name: entry().file.name })}
            value={entry().paymentId}
            onChange={(event) => choose(entry().key, event.currentTarget.value)}
          >
            <option value="">{m.choose()}</option>
            <For each={props.expenses} keyed={(expense) => expense.id}>
              {(expense) => <option value={expense().id}>{expenseLabel(expense())}</option>}
            </For>
          </SelectField>
        )}
      </For>
      <div class={actionsClass}>
        <SaveButton
          variant="outline"
          label={m.receipts_link()}
          busyLabel={m.saving()}
          busy={props.upload.action.busy()}
        />
        <Button onClick={() => void discard()}>{m.receipts_discard()}</Button>
      </div>
    </form>
  );
};

export const UploadSection = (props: { work: Work; expenses: Expense[] }) => {
  const upload = createUpload(props.work);
  const submit = async (event: SubmitEvent, close: () => void) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const files = [...(form.querySelector<HTMLInputElement>('input[type="file"]')?.files ?? [])];
    if (!files.length || !files.every(usableReceipt)) {
      upload.action.setNotice("");
      return void upload.action.setError(m.receipt_rejected());
    }
    const done = await upload.store(
      files.map((file) => ({ file })),
      [],
      () => form.reset(),
    );
    if (done) {
      close();
      if (upload.unknown().length) focus("unbekannt");
    }
  };
  return (
    <Section id="belege" title={m.receipts_title()}>
      <OpenForm
        id="open-receipt-upload"
        label={m.receipts_open()}
        icon={UploadIcon}
        variant="outline"
      >
        {(close) => (
          <form class={formClass} onSubmit={(event) => void submit(event, close)}>
            <TextField
              label={m.receipts_files()}
              type="file"
              multiple
              required
              accept={receiptAccept}
              hint={m.receipt_hint()}
            />
            <div class={actionsClass}>
              <SaveButton
                variant="outline"
                label={m.receipts_upload()}
                busyLabel={m.saving()}
                busy={upload.action.busy()}
              />
              <Button
                aria-disabled={upload.action.busy() ? "true" : "false"}
                onClick={() => {
                  if (upload.action.busy()) return;
                  close();
                }}
              >
                {m.cancel()}
              </Button>
            </div>
          </form>
        )}
      </OpenForm>
      <Show when={upload.unknown().length}>
        <UnknownFiles upload={upload} expenses={props.expenses} />
      </Show>
      <Messages action={upload.action} />
    </Section>
  );
};

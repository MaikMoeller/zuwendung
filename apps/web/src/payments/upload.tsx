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
import { createAction } from "../antrag/action.ts";
import { createPick } from "../antrag/files.tsx";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import type { Work } from "../deadlines/work.ts";
import { holdFocus, rescueFocus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { giveUp } from "../frame/give-up.ts";
import { OpenForm } from "../frame/opened.tsx";
import { m } from "../paraglide/messages.js";
import {
  receiptAccept,
  receiptError,
  type Unlinked,
  type Upload,
  uploadReceipts,
  usableReceipt,
} from "./files.ts";
import { expenseLabel } from "./label.ts";
import type { Expense } from "./types.ts";

type Unknown = Unlinked & { paymentId: string };
const headingId = "belege";
const errorId = `${headingId}-error`;

/** Files that are linked now go, newly unknown ones come, all others keep what was chosen. */
const merge = (list: Unknown[], uploads: Upload[], found: Unlinked[]) => {
  const linked = uploads.flatMap(({ file, paymentId }) => (paymentId ? [file] : []));
  const kept = list.filter(({ file }) => !linked.includes(file));
  const entries = new Map(kept.map((entry) => [entry.sha256, entry]));
  for (const entry of found)
    if (!entries.has(entry.sha256)) entries.set(entry.sha256, { ...entry, paymentId: "" });
  return [...entries.values()];
};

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
  const clear = () => {
    action.setError("");
    action.setNotice("");
  };
  const store = (uploads: Upload[], settle: () => void) =>
    action.run(async () => {
      const result = await uploadReceipts(uploads);
      if (result.error) {
        await work.reload();
        action.setError(receiptError(result.error));
        return false;
      }
      setUnknown((list) => merge(list, uploads, result.unknown));
      settle();
      if (!(await work.reload())) {
        action.setError(m.saved_not_loaded());
        return false;
      }
      action.setNotice(m.receipts_stored({ count: result.stored }));
      return true;
    });
  return { action, clear, unknown, setUnknown, store };
};

const UnknownFiles = (props: { upload: ReturnType<typeof createUpload>; expenses: Expense[] }) => {
  const choose = (key: string, paymentId: string) =>
    props.upload.setUnknown((list) =>
      list.map((entry) => (entry.sha256 === key ? { ...entry, paymentId } : entry)),
    );
  const discard = async () => {
    if (
      props.upload.action.busy() ||
      !(await ask(m.receipts_discard_confirm(), m.discard_action()))
    )
      return;
    props.upload.setUnknown([]);
    rescueFocus("open-receipt-upload", headingId);
  };
  const link = async (event: SubmitEvent) => {
    event.preventDefault();
    const linked = props.upload.unknown().filter((entry) => entry.paymentId);
    if (!linked.length) return void props.upload.action.setError(m.receipts_choose_booking());
    const move = holdFocus();
    // The button that opens the upload is gone while its form is open.
    if (await props.upload.store(linked, () => {}))
      move("unbekannt", "open-receipt-upload", headingId);
    else rescueFocus(errorId, headingId);
  };
  return (
    <form class={formClass} onSubmit={link} aria-labelledby="unbekannt">
      <h3 class="font-semibold wrap-anywhere" id="unbekannt" tabindex={-1}>
        {m.receipts_unknown_title()}
      </h3>
      <p class={hintClass}>{m.receipts_unknown_hint()}</p>
      <For each={props.upload.unknown()} keyed={(entry) => entry.sha256}>
        {(entry) => (
          <SelectField
            label={m.receipts_booking_for({ name: entry().file.name })}
            value={entry().paymentId}
            onChange={(event) => choose(entry().sha256, event.currentTarget.value)}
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
        <Button aria-disabled={busyState(props.upload.action)} onClick={() => void discard()}>
          {m.receipts_discard()}
        </Button>
      </div>
    </form>
  );
};

const UploadForm = (props: {
  work: Work;
  upload: ReturnType<typeof createUpload>;
  close: () => void;
}) => {
  const picked = createPick(props.work, m.receipts_files());
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const files = [...(form.querySelector<HTMLInputElement>('input[type="file"]')?.files ?? [])];
    if (!files.length || !files.every(usableReceipt)) {
      props.upload.action.setNotice("");
      return void props.upload.action.setError(m.receipt_rejected());
    }
    const move = holdFocus();
    const done = await props.upload.store(
      files.map((file) => ({ file })),
      () => picked.uploaded(form, ...files),
    );
    // What was picked during the upload stays in the form.
    if (!done || picked.dirty()) return;
    if (props.upload.unknown().length) move("unbekannt");
    props.close();
  };
  return (
    <form class={formClass} onSubmit={(event) => void submit(event)}>
      <TextField
        label={m.receipts_files()}
        type="file"
        multiple
        required
        accept={receiptAccept}
        hint={m.receipt_hint()}
        onChange={(event) => picked.pick(event.currentTarget)}
      />
      <div class={actionsClass}>
        <SaveButton
          variant="outline"
          label={m.receipts_upload()}
          busyLabel={m.saving()}
          busy={props.upload.action.busy()}
        />
        <Button
          aria-disabled={busyState(props.upload.action)}
          onClick={async () => {
            if (props.upload.action.busy()) return;
            if (!(await giveUp(picked))) return;
            props.upload.clear();
            props.close();
          }}
        >
          {m.cancel()}
        </Button>
      </div>
    </form>
  );
};

export const UploadSection = (props: { work: Work; expenses: Expense[] }) => {
  const upload = createUpload(props.work);
  return (
    <Section id={headingId} title={m.receipts_title()}>
      <OpenForm
        id="open-receipt-upload"
        label={m.receipts_open()}
        icon={UploadIcon}
        variant="outline"
        onOpen={upload.clear}
      >
        {(close) => <UploadForm work={props.work} upload={upload} close={close} />}
      </OpenForm>
      <Show when={upload.unknown().length}>
        <UnknownFiles upload={upload} expenses={props.expenses} />
      </Show>
      <Messages action={upload.action} errorId={errorId} />
    </Section>
  );
};

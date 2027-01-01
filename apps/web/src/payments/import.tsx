import {
  actionsClass,
  Button,
  formClass,
  hintClass,
  List,
  SaveButton,
  TextField,
} from "@zuwendung/ui";
import { Upload } from "lucide";
import { createSignal, Show } from "solid-js";
import { applicationError, createAction } from "../antrag/action.ts";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { api } from "../api.ts";
import type { Work } from "../deadlines/work.ts";
import { holdFocus, rescueFocus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { OpenForm } from "../frame/opened.tsx";
import { m } from "../paraglide/messages.js";
import { blockedName, PreviewList } from "./preview.tsx";
import { type Choices, noChoices, selection } from "./selection.ts";
import type { CaseChoice, Expense, ImportResult, Preview } from "./types.ts";

const maxCsvBytes = 2_000_000;
type CsvPlace = { line?: number; column?: string; file?: "bookings" | "receipts" };
type Files = { bookings: File; receipts?: File };
const errorId = "import-error";

const importError = (error: string, place?: CsvPlace) => {
  if (error === "invalid_csv")
    return m.import_csv_error({
      file: place?.file === "receipts" ? m.import_receipts_file() : m.import_bookings_file(),
      line: String(place?.line ?? "?"),
      column: place?.column ?? "?",
    });
  if (error === "stale_preview") return m.import_stale();
  if (error === "invalid_selection") return m.import_invalid_selection();
  if (error === "too_large") return m.import_too_large();
  return applicationError(error);
};

const picked = (form: HTMLFormElement, name: string) =>
  form.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.files?.[0];

const body = ({ bookings, receipts }: Files) => {
  const data = new FormData();
  data.set("bookings", bookings);
  if (receipts) data.set("receipts", receipts);
  return data;
};

const createImport = (work: Work) => {
  const action = createAction();
  const [shown, setShown] = createSignal<{ preview: Preview; files: Files }>();
  const [choices, setChoices] = createSignal<Choices>(noChoices);
  const [result, setResult] = createSignal<ImportResult>();
  // Counts the chosen files, because an answer only speaks about the files it was asked for.
  const state = { turn: 0 };
  const drop = () => {
    setShown(undefined);
    setChoices(noChoices);
  };
  const choose = () => {
    state.turn += 1;
    drop();
  };
  work.inputs.track(m.import_title(), {
    dirty: () => shown() !== undefined,
    typed: () => null,
    discard: () => {
      drop();
      return undefined;
    },
  });
  const change = (kind: keyof Choices, number: string, value: string | boolean) =>
    setChoices((current) => ({ ...current, [kind]: { ...current[kind], [number]: value } }));
  const preview = (files: Files) =>
    action.run(async () => {
      setResult(undefined);
      const { turn } = state;
      const move = holdFocus();
      const answer = await api<Preview, CsvPlace>(
        "/zahlungen/import/vorschau",
        "POST",
        body(files),
      );
      if (turn !== state.turn) return false;
      if (!answer.ok) {
        drop();
        action.setError(importError(answer.error, answer.details));
        return false;
      }
      setChoices(noChoices);
      setShown({ preview: answer.data, files });
      move("vorschau");
      return true;
    });
  const confirm = (form: HTMLFormElement, close: () => void) => {
    const current = shown();
    if (!current) return;
    return action.run(async () => {
      const chosen = selection(current.preview, choices());
      if (!chosen) {
        action.setError(m.import_target_missing());
        return false;
      }
      const data = body(current.files);
      data.set("selection", JSON.stringify(chosen));
      const { turn } = state;
      const move = holdFocus();
      const answer = await api<ImportResult, CsvPlace>("/zahlungen/import", "POST", data);
      if (!answer.ok) {
        if (answer.error === "stale_preview") {
          if (turn === state.turn) drop();
          await work.reload();
        }
        action.setError(importError(answer.error, answer.details));
        // An outdated preview goes together with the button that had the focus.
        rescueFocus(errorId);
        return false;
      }
      // Other files chosen in the meantime wait for their own preview.
      if (turn === state.turn) {
        drop();
        form.reset();
      }
      setResult(answer.data);
      if (!(await work.reload())) {
        action.setError(m.saved_not_loaded());
        rescueFocus(errorId);
        return false;
      }
      if (turn === state.turn) {
        move("import-ergebnis");
        close();
      }
      return true;
    });
  };
  return { action, shown, choices, result, drop, choose, change, preview, confirm };
};

const Result = (props: { result: ImportResult }) => (
  <>
    <p id="import-ergebnis" tabindex={-1} role="status">
      {m.import_done({ count: props.result.imported, skipped: props.result.skipped })}
    </p>
    <Show when={props.result.blocked.length}>
      <p>{m.import_blocked_title()}</p>
      <List>
        {props.result.blocked.map(({ number, reason }) => (
          <li class="px-4 py-3 wrap-anywhere">
            {number}: {blockedName(reason)}
          </li>
        ))}
      </List>
    </Show>
  </>
);

export const ImportSection = (props: { work: Work; expenses: Expense[]; cases: CaseChoice[] }) => {
  const form = createImport(props.work);
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const element = event.currentTarget as HTMLFormElement;
    const bookings = picked(element, "bookings");
    const receipts = picked(element, "receipts");
    if (!bookings) return void form.action.setError(m.import_choose_bookings());
    if (bookings.size > maxCsvBytes || (receipts?.size ?? 0) > maxCsvBytes)
      return void form.action.setError(m.import_too_large());
    await form.preview({ bookings, ...(receipts && { receipts }) });
  };
  return (
    <Section id="import" title={m.import_title()}>
      <p class={hintClass}>{m.import_hint()}</p>
      <OpenForm
        id="open-import"
        label={m.import_open()}
        icon={Upload}
        variant="primary"
        onOpen={() => form.action.setError("")}
      >
        {(close) => (
          <>
            <form class={formClass} id="import-form" onSubmit={submit}>
              <TextField
                label={m.import_bookings_file()}
                type="file"
                name="bookings"
                accept=".csv"
                required
                onChange={form.choose}
              />
              <TextField
                label={m.import_receipts_optional()}
                type="file"
                name="receipts"
                accept=".csv"
                onChange={form.choose}
              />
              <div class={actionsClass}>
                <SaveButton
                  variant={form.shown() ? "outline" : "primary"}
                  label={m.import_preview()}
                  busyLabel={m.saving()}
                  busy={form.action.busy()}
                />
                <Button
                  aria-disabled={busyState(form.action)}
                  onClick={async () => {
                    if (form.action.busy()) return;
                    if (form.shown() && !(await ask(m.import_cancel(), m.discard_action()))) return;
                    form.drop();
                    form.action.setError("");
                    close();
                  }}
                >
                  {m.cancel()}
                </Button>
              </div>
            </form>
            <Show when={form.shown()}>
              {(current) => (
                <>
                  <PreviewList
                    preview={current().preview}
                    choices={form.choices()}
                    change={form.change}
                    expenses={props.expenses}
                    cases={props.cases}
                  />
                  <SaveButton
                    type="button"
                    label={m.import_run()}
                    busyLabel={m.saving()}
                    busy={form.action.busy()}
                    onClick={() => {
                      const element = document.getElementById("import-form");
                      if (element instanceof HTMLFormElement) void form.confirm(element, close);
                    }}
                  />
                </>
              )}
            </Show>
          </>
        )}
      </OpenForm>
      <Show when={form.result()}>{(done) => <Result result={done()} />}</Show>
      <Messages action={form.action} errorId={errorId} />
    </Section>
  );
};

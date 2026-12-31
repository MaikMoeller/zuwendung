import { createSignal, Show } from "solid-js";
import { applicationError, createAction } from "../antrag/action.ts";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { api } from "../api.ts";
import type { Work } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { m } from "../paraglide/messages.js";
import { blockedName, type Choices, noChoices, PreviewList } from "./preview.tsx";
import type { CaseChoice, Expense, ImportResult, Preview } from "./types.ts";

const maxCsvBytes = 2_000_000;
type CsvPlace = { line?: number; column?: string; file?: "bookings" | "receipts" };
type Files = { bookings: File; receipts?: File };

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

/** Null if an income with a chosen kind has no target yet. */
const selection = (preview: Preview, choices: Choices) => {
  const income = [];
  for (const { number } of preview.rows) {
    const role = choices.role[number];
    if (!role) continue;
    const target = choices.target[number];
    if (!target) return null;
    if (role === "foerderung") income.push({ number, role, akteId: target });
    else if (target.startsWith("id:")) income.push({ number, role, paymentId: target.slice(3) });
    else income.push({ number, role, expenseNumber: target.slice("number:".length) });
  }
  const confirmed = preview.rows
    .filter((row) => row.requiresConfirmation && choices.confirmed[row.number])
    .map((row) => row.number);
  return { checksum: preview.checksum, confirmed, income };
};

const createImport = (work: Work) => {
  const action = createAction();
  const [shown, setShown] = createSignal<{ preview: Preview; files: Files }>();
  const [choices, setChoices] = createSignal<Choices>(noChoices);
  const [result, setResult] = createSignal<ImportResult>();
  work.inputs.track(m.import_title(), {
    dirty: () => shown() !== undefined,
    typed: () => null,
    discard: () => setShown(undefined),
  });
  const drop = () => {
    setShown(undefined);
    setChoices(noChoices);
  };
  const change = (kind: keyof Choices, number: string, value: string | boolean) =>
    setChoices((current) => ({ ...current, [kind]: { ...current[kind], [number]: value } }));
  const preview = (files: Files) =>
    action.run(async () => {
      setResult(undefined);
      const answer = await api<Preview, CsvPlace>(
        "/zahlungen/import/vorschau",
        "POST",
        body(files),
      );
      if (!answer.ok) {
        drop();
        action.setError(importError(answer.error, answer.details));
        return false;
      }
      setChoices(noChoices);
      setShown({ preview: answer.data, files });
      focus("vorschau");
      return true;
    });
  const confirm = (form: HTMLFormElement) => {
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
      const answer = await api<ImportResult, CsvPlace>("/zahlungen/import", "POST", data);
      if (!answer.ok) {
        if (answer.error === "stale_preview") {
          drop();
          await work.reload();
        }
        action.setError(importError(answer.error, answer.details));
        return false;
      }
      drop();
      form.reset();
      setResult(answer.data);
      if (!(await work.reload())) {
        action.setError(m.saved_not_loaded());
        return false;
      }
      focus("import-ergebnis");
      return true;
    });
  };
  return { action, shown, choices, result, drop, change, preview, confirm };
};

const Result = (props: { result: ImportResult }) => (
  <>
    <p id="import-ergebnis" tabindex={-1} role="status">
      {m.import_done({ count: props.result.imported, skipped: props.result.skipped })}
    </p>
    <Show when={props.result.blocked.length}>
      <p>{m.import_blocked_title()}</p>
      <ul>
        {props.result.blocked.map(({ number, reason }) => (
          <li>
            {number}: {blockedName(reason)}
          </li>
        ))}
      </ul>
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
      <p class="hint">{m.import_hint()}</p>
      <form id="import-form" onSubmit={submit}>
        <label>
          {m.import_bookings_file()}
          <input type="file" name="bookings" accept=".csv" required onChange={form.drop} />
        </label>
        <label>
          {m.import_receipts_optional()}
          <input type="file" name="receipts" accept=".csv" onChange={form.drop} />
        </label>
        <button type="submit" aria-disabled={busyState(form.action)}>
          {m.import_preview()}
        </button>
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
            <button
              type="button"
              class="primary"
              aria-disabled={busyState(form.action)}
              onClick={(event) => {
                const element = event.currentTarget.closest("section")?.querySelector("form");
                if (element) void form.confirm(element);
              }}
            >
              {m.import_run()}
            </button>
          </>
        )}
      </Show>
      <Show when={form.result()}>{(done) => <Result result={done()} />}</Show>
      <Messages action={form.action} />
    </Section>
  );
};

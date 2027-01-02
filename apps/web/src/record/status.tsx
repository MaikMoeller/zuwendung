import { actionsClass, Button, errorClass, formClass, linkTargetClass } from "@zuwendung/ui";
import { createSignal, flush, Show } from "solid-js";
import { api } from "../api.ts";
import type { Work } from "../deadlines/work.ts";
import { Area } from "../fit/fields.tsx";
import { createTracked } from "../fit/tracked.ts";
import { focus } from "../forms.tsx";
import { CancelButton } from "../frame/give-up.tsx";
import { type CaseStatus, type LeadStatus, type RecordSummary, writeError } from "../funding.ts";
import { m } from "../paraglide/messages.js";

/** The heading of the card that says what to do next */
export const stepId = "next-step";
/** The button in the card that opens this form */
export const stepButtonId = (form: string) => `${stepId}-${form}`;

type Status = LeadStatus | CaseStatus;

/** Changes the status of a programme or a case. The page shows one message for all its buttons. */
export const createStatusChange = (
  work: Work,
  group: "treffer" | "akten",
  row: () => RecordSummary,
) => {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [conflict, setConflict] = createSignal(false);
  // Closing with open obligations is allowed, but worth a hint.
  const [notice, setNotice] = createSignal("");
  // Lives here and not in the card, so a new status does not take the open form away.
  const [form, setForm] = createSignal("");
  const endpoint = () => `/${group}/${encodeURIComponent(row().id)}`;
  const clear = () => {
    setError("");
    setConflict(false);
  };
  const open = (name: string) => {
    clear();
    setForm(name);
    flush();
    document
      .getElementById("step-form")
      ?.querySelector<HTMLElement>("input, select, textarea")
      ?.focus();
  };
  const close = () => {
    const button = stepButtonId(form());
    clear();
    setForm("");
    flush();
    // A form from the menu has no button in the card.
    focus(document.getElementById(button) ? button : stepId);
  };
  const update = async (status: Status, reason?: string, settle?: () => void) => {
    if (busy()) return;
    setBusy(true);
    clear();
    const before = document.activeElement;
    try {
      const result = await api<{ openObligations?: { title: string }[] }>(
        `${endpoint()}/status`,
        "POST",
        { status, version: row().version, reason },
      );
      if (!result.ok) {
        setError(writeError(result.error));
        setConflict(result.status === 409);
        // The page shows what is stored now, the typed reason stays.
        if (result.status === 409) await work.reload();
        return;
      }
      const left = result.data.openObligations ?? [];
      setNotice(
        left.length ? m.closed_with_open({ names: left.map(({ title }) => title).join(", ") }) : "",
      );
      if (!(await work.reload(settle))) return void setError(m.saved_not_loaded());
      setForm("");
      flush();
      // Whoever went on in the meantime keeps the focus, as does input that just lost its field.
      const now = document.activeElement;
      if (now === before || now === document.body) focus("funding-heading");
    } catch {
      setError(m.error_generic());
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, conflict, notice, form, open, close, update, endpoint };
};
export type StatusChange = ReturnType<typeof createStatusChange>;

/** Rejecting a programme and discarding a draft need a reason. */
export const ReasonForm = (props: {
  work: Work;
  change: StatusChange;
  status: Status;
  label: string;
  /** What follows from it, readable before anything happens */
  hint: string;
}) => {
  const form = createTracked(props.work, props.label, {
    reason: { label: m.reason(), stored: () => "" },
  });
  return (
    <form
      class={formClass}
      aria-label={props.label}
      onSubmit={(event) => {
        event.preventDefault();
        const sent = form.values();
        void props.change.update(props.status, sent.reason, () => form.settle(sent));
      }}
    >
      <Area
        label={m.reason()}
        hint={props.hint}
        field={form.fields.reason}
        required
        maxlength={1000}
        rows={2}
      />
      <div class={actionsClass}>
        <Button
          type="submit"
          variant="primary"
          aria-disabled={props.change.busy() ? "true" : "false"}
        >
          {props.label}
        </Button>
        <CancelButton
          busy={props.change.busy()}
          inputs={[form]}
          onCancel={() => props.change.close()}
        />
      </div>
    </form>
  );
};

/** What came of a change, right below the card */
export const StatusMessages = (props: { change: StatusChange }) => (
  <div class="grid grid-cols-1 gap-2 not-empty:mt-2">
    <p role="status" class="empty:hidden">
      {props.change.notice()}
    </p>
    <Show when={props.change.error()}>
      <p
        class={errorClass}
        role="alert"
        tabindex={-1}
        ref={(alert) =>
          queueMicrotask(() => {
            if (alert.isConnected) alert.focus();
          })
        }
      >
        {props.change.error()}
      </p>
    </Show>
    <Show when={props.change.conflict()}>
      <a class={linkTargetClass} href={props.change.endpoint()} target="_blank" rel="noopener">
        {m.current_record()}
      </a>
    </Show>
  </div>
);

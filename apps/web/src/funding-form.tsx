import { Link } from "@tanstack/solid-router";
import {
  actionsClass,
  Button,
  buttonClass,
  formClass,
  List,
  linkTargetClass,
  SaveButton,
  SelectField,
  TextAreaField,
} from "@zuwendung/ui";
import { createSignal, createUniqueId, For, Show, untrack } from "solid-js";
import { euroToCents } from "../../../packages/foerderung/src/fields.ts";
import { api } from "./api.ts";
import { ErrorMessage, focus, rescueFocus } from "./forms.tsx";
import {
  type Case,
  type CaseStatus,
  type Lead,
  type LeadStatus,
  statusLabel,
  writeError,
} from "./funding.ts";
import { type AmountField, FundingFields } from "./funding-fields.tsx";
import { m } from "./paraglide/messages.js";

const initialStatuses = ["entwurf", "eingereicht", "bewilligt"] as const;
type Candidate = Pick<Lead, "id" | "name" | "giver"> & {
  group: "treffer" | "akten";
  status: LeadStatus | CaseStatus;
};
type Saved = { row: { id: string; version: number }; approvalRevoked?: boolean };

const values = (form: FormData) => {
  const read = (key: string) => String(form.get(key) ?? "").trim();
  const amountState = read("amountState");
  const from = amountState === "bekannt" ? read("amountFrom") : "";
  const to = amountState === "bekannt" ? read("amountTo") : "";
  const amountFromCents = from ? euroToCents(from) : null;
  const amountToCents = to ? euroToCents(to) : null;
  const invalidFrom = (!from && !to) || (from && amountFromCents === null);
  const invalidTo =
    (to && amountToCents === null) ||
    (amountFromCents !== null && amountToCents !== null && amountFromCents > amountToCents);
  if (amountState === "bekannt" && (invalidFrom || invalidTo))
    return { invalid: invalidFrom ? "amountFrom" : "amountTo" } as const;
  return {
    fields: {
      name: read("name"),
      giver: read("giver") || null,
      kind: read("kind") || null,
      sourceUrl: read("sourceUrl") || null,
      checkedAt: read("checkedAt") || null,
      deadlineState: read("deadlineState"),
      deadline: read("deadline") || null,
      amountState,
      amountFromCents,
      amountToCents,
      rationale: read("rationale") || null,
    },
  };
};

const Duplicates = (props: { matches: Candidate[] }) => (
  <Show when={props.matches.length}>
    <List>
      <For each={props.matches}>
        {(entry) => (
          <li class="flex flex-wrap items-center justify-between gap-3 px-4 py-3 wrap-anywhere">
            <a
              class={linkTargetClass}
              href={`/${entry.group}/${encodeURIComponent(entry.id)}`}
              target="_blank"
              rel="noopener"
            >
              {entry.name}
            </a>
            <span>
              {entry.group === "treffer" ? m.lead_record() : m.case_record()} ·{" "}
              {entry.giver ?? m.unknown()} · {statusLabel[entry.status]()}
            </span>
          </li>
        )}
      </For>
    </List>
  </Show>
);

const CaseFields = (props: { record: Lead | Case | undefined }) => (
  <>
    <TextAreaField
      label={m.notes()}
      name="notes"
      rows={4}
      maxlength={2500}
      defaultValue={props.record && "notes" in props.record ? props.record.notes : ""}
    />
    <Show when={!props.record}>
      <SelectField label={m.status()} name="status">
        <For each={initialStatuses}>
          {(status) => <option value={status}>{statusLabel[status]()}</option>}
        </For>
      </SelectField>
    </Show>
  </>
);

const Cancel = (props: {
  group: "treffer" | "akten";
  creating: boolean;
  /** A running save can no longer be stopped. */
  busy: boolean;
  onCancel: (() => void) | undefined;
}) => (
  <>
    <Show when={props.onCancel}>
      <Button
        aria-disabled={props.busy ? "true" : "false"}
        onClick={() => props.busy || props.onCancel?.()}
      >
        {m.cancel()}
      </Button>
    </Show>
    <Show when={props.creating}>
      <Link
        class={buttonClass({ variant: "ghost" })}
        to={`/${props.group}`}
        aria-disabled={props.busy ? "true" : "false"}
        onClick={(event) => {
          if (props.busy) event.preventDefault();
        }}
      >
        {m.cancel()}
      </Link>
    </Show>
  </>
);

/** Read hidden fields too, so selecting “unknown” does not silently discard a draft. */
const snapshot = (form: HTMLFormElement) =>
  JSON.stringify(
    Array.from(
      form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
        "input, select, textarea",
      ),
      (field) => field.value,
    ),
  );

/** Compares the form with what is stored, for a page that wants to know about unsaved input. */
const createBaseline = (report: () => ((dirty: boolean) => void) | undefined) => {
  // let: the element exists only once the form is rendered.
  let form: HTMLFormElement | undefined;
  // let: what is stored changes with every save.
  let stored = "";
  const values = () => (form ? snapshot(form) : "");
  const check = () => report()?.(values() !== stored);
  return {
    ref: (element: HTMLFormElement) => {
      form = element;
      queueMicrotask(() => {
        stored = values();
      });
    },
    values,
    check,
    /** What was typed while saving is not stored yet. */
    settle: (sent: string) => {
      stored = sent;
      check();
    },
  };
};

export const FundingForm = (props: {
  group: "treffer" | "akten";
  record?: Lead | Case;
  onSaved: (id: string, approvalRevoked?: boolean) => Promise<void>;
  onCancel?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  /** Somebody else saved in the meantime. What is typed stays in the form. */
  onConflict?: () => Promise<unknown>;
}) => {
  // The write version belongs to the displayed form, even if another loader refreshes in the background.
  const initial = untrack(() => props.record);
  // let: every save brings a newer version.
  let version = initial?.version;
  const isLead = props.group === "treffer";
  const isCase = !isLead;
  const requireSource = isLead || Boolean(initial && "trefferId" in initial && initial.trefferId);
  const formId = createUniqueId();
  const errorId = `${formId}-error`;
  const amountId = (field: AmountField) => `${formId}-${field}`;
  const [invalidAmount, setInvalidAmount] = createSignal<AmountField>();
  const baseline = createBaseline(() => props.onDirtyChange);
  const changed = () => {
    setInvalidAmount(undefined);
    baseline.check();
  };
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [conflict, setConflict] = createSignal(false);
  const [checked, setChecked] = createSignal("");
  const [matches, setMatches] = createSignal<Candidate[]>([]);
  const endpoint = initial
    ? `/${props.group}/${encodeURIComponent(initial.id)}`
    : `/${props.group}`;

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy()) return;
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const { fields, invalid } = values(form);
    setConflict(false);
    setError("");
    setInvalidAmount(invalid);
    if (invalid) {
      setMatches([]);
      return focus(amountId(invalid));
    }
    const fingerprint = JSON.stringify(fields);
    const confirmDuplicate =
      event.submitter?.getAttribute("value") === "confirm" && checked() === fingerprint;
    // The button to confirm stays for another try, unless the answer was about other fields.
    const fail = (text: string) => {
      if (!confirmDuplicate) setMatches([]);
      setError(text);
      rescueFocus(errorId);
    };
    const sent = baseline.values();
    setBusy(true);
    try {
      const result = await api<Saved, { matches?: Candidate[] }>(
        endpoint,
        initial ? "PUT" : "POST",
        {
          ...fields,
          ...(initial && { version }),
          ...(isCase && { notes: String(form.get("notes") ?? "") }),
          ...(isCase && !initial && { status: form.get("status") }),
          ...(!initial && confirmDuplicate && { confirmDuplicate }),
        },
      );
      if (result.ok) {
        version = result.data.row.version;
        baseline.settle(sent);
        return await props.onSaved(result.data.row.id, result.data.approvalRevoked);
      }
      if (result.error === "duplicate") {
        setChecked(fingerprint);
        setMatches(result.details?.matches ?? []);
        setError(m.duplicates());
        return rescueFocus(errorId);
      }
      fail(writeError(result.error));
      setConflict(result.error === "stale_version" || result.error === "invalid_transition");
      if (result.error === "stale_version") await props.onConflict?.();
    } catch {
      fail(m.error_generic());
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      class={formClass}
      ref={baseline.ref}
      onInput={changed}
      onChange={changed}
      onSubmit={submit}
    >
      {/* A new record leaves this page once it is stored, and later input would be lost with it. */}
      <fieldset class="contents" disabled={!initial && busy()}>
        <FundingFields
          amountId={amountId}
          invalidAmount={invalidAmount()}
          focusName={Boolean(initial)}
          record={initial}
          requireCore={isLead || !initial}
          requireSource={requireSource}
        />
        <Show when={isCase}>
          <CaseFields record={initial} />
        </Show>
      </fieldset>
      <ErrorMessage text={error()} id={errorId} />
      <Show when={conflict() && initial}>
        <a class={linkTargetClass} href={endpoint} target="_blank" rel="noopener">
          {m.current_record()}
        </a>
      </Show>
      <Duplicates matches={matches()} />
      <div class={actionsClass}>
        <SaveButton label={m.save()} busyLabel={m.saving()} busy={busy()} />
        <Show when={matches().length}>
          <SaveButton
            value="confirm"
            variant="outline"
            label={m.confirm_duplicate()}
            busyLabel={m.saving()}
            busy={busy()}
          />
        </Show>
        <Cancel group={props.group} creating={!initial} busy={busy()} onCancel={props.onCancel} />
      </div>
    </form>
  );
};

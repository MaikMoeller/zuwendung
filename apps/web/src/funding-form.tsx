import { Link } from "@tanstack/solid-router";
import { createSignal, For, Show, untrack } from "solid-js";
import { euroToCents, kinds } from "../../../packages/foerderung/src/fields.ts";
import { api } from "./api.ts";
import { ErrorMessage } from "./forms.tsx";
import {
  type Case,
  type CaseStatus,
  type Fields,
  germanEuros,
  kindLabel,
  type Lead,
  type LeadStatus,
  statusLabel,
  writeError,
} from "./funding.ts";
import { m } from "./paraglide/messages.js";

const initialStatuses = ["entwurf", "eingereicht", "bewilligt"] as const;
type Candidate = Pick<Lead, "id" | "name" | "giver"> & {
  group: "treffer" | "akten";
  status: LeadStatus | CaseStatus;
};
type Saved = { row: { id: string }; approvalRevoked?: boolean };

const values = (form: FormData) => {
  const read = (key: string) => String(form.get(key) ?? "").trim();
  const amountState = read("amountState");
  const from = amountState === "bekannt" ? read("amountFrom") : "";
  const to = amountState === "bekannt" ? read("amountTo") : "";
  const amountFromCents = from ? euroToCents(from) : null;
  const amountToCents = to ? euroToCents(to) : null;
  if (
    amountState === "bekannt" &&
    ((!from && !to) ||
      (from && amountFromCents === null) ||
      (to && amountToCents === null) ||
      (amountFromCents !== null && amountToCents !== null && amountFromCents > amountToCents))
  )
    return null;
  return {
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
  };
};

export const FundingForm = (props: {
  group: "treffer" | "akten";
  record?: Lead | Case;
  onSaved: (id: string, approvalRevoked?: boolean) => Promise<void>;
  onCancel?: () => void;
}) => {
  // The write version belongs to the displayed form, even if another loader refreshes in the background.
  const initial = untrack(() => props.record);
  const isLead = props.group === "treffer";
  const isCase = !isLead;
  const requireSource = isLead || Boolean(initial && "trefferId" in initial && initial.trefferId);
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
    const fields = values(form);
    setConflict(false);
    setMatches([]);
    setError("");
    if (!fields) return void setError(m.amount_error());
    const fingerprint = JSON.stringify(fields);
    const confirmDuplicate =
      event.submitter?.getAttribute("value") === "confirm" && checked() === fingerprint;
    setBusy(true);
    try {
      const result = await api<Saved, { matches?: Candidate[] }>(
        endpoint,
        initial ? "PUT" : "POST",
        {
          ...fields,
          ...(initial && { version: initial.version }),
          ...(isCase && { notes: String(form.get("notes") ?? "") }),
          ...(isCase && !initial && { status: form.get("status") }),
          ...(!initial && confirmDuplicate && { confirmDuplicate }),
        },
      );
      if (result.ok) return await props.onSaved(result.data.row.id, result.data.approvalRevoked);
      if (result.error === "duplicate") {
        setChecked(fingerprint);
        setMatches(result.details?.matches ?? []);
        return void setError(m.duplicates());
      }
      setError(writeError(result.error));
      setConflict(result.error === "stale_version" || result.error === "invalid_transition");
    } catch {
      setError(m.error_generic());
    } finally {
      setBusy(false);
    }
  };

  return (
    <form class="panel" onSubmit={submit}>
      <FundingFields
        focusName={Boolean(initial)}
        record={initial}
        requireCore={isLead || !initial}
        requireSource={requireSource}
      />
      <Show when={isCase}>
        <label>
          {m.notes()}
          <textarea
            name="notes"
            rows={4}
            maxlength={2500}
            value={initial && "notes" in initial ? initial.notes : ""}
          />
        </label>
        <Show when={!initial}>
          <label>
            {m.status()}
            <select name="status">
              <For each={initialStatuses}>
                {(status) => <option value={status}>{statusLabel[status]()}</option>}
              </For>
            </select>
          </label>
        </Show>
      </Show>
      <ErrorMessage text={error()} />
      <Show when={conflict() && initial}>
        <a href={endpoint} target="_blank" rel="noopener">
          {m.current_record()}
        </a>
      </Show>
      <Show when={matches().length}>
        <ul class="entries">
          <For each={matches()}>
            {(entry) => (
              <li>
                <a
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
        </ul>
      </Show>
      <div class="record-actions">
        <button type="submit" class="primary" disabled={busy()}>
          {m.save()}
        </button>
        <Show when={matches().length}>
          <button type="submit" value="confirm" disabled={busy()}>
            {m.confirm_duplicate()}
          </button>
        </Show>
        <Show when={props.onCancel}>
          <button type="button" onClick={props.onCancel}>
            {m.cancel()}
          </button>
        </Show>
        <Show when={!initial}>
          <Link to={isLead ? "/treffer" : "/akten"}>{m.cancel()}</Link>
        </Show>
      </div>
    </form>
  );
};

const FundingFields = (props: {
  record: Fields | undefined;
  focusName: boolean;
  requireCore: boolean;
  requireSource: boolean;
}) => {
  const [deadlineState, setDeadline] = createSignal(
    untrack(() => props.record?.deadlineState ?? "unklar"),
  );
  const [amountState, setAmount] = createSignal(
    untrack(() => props.record?.amountState ?? "unklar"),
  );
  return (
    <>
      <label>
        {m.field_name()}
        <input
          name="name"
          required
          maxlength={200}
          value={props.record?.name ?? ""}
          ref={(input) => {
            if (props.focusName)
              queueMicrotask(() => {
                if (input.isConnected) input.focus();
              });
          }}
        />
      </label>
      <label>
        {m.giver()}
        <input
          name="giver"
          required={props.requireCore}
          maxlength={200}
          value={props.record?.giver ?? ""}
        />
      </label>
      <label>
        {m.kind()}
        <select name="kind" required={props.requireCore} value={props.record?.kind ?? ""}>
          <option value="">{m.choose()}</option>
          <For each={kinds}>{(kind) => <option value={kind}>{kindLabel[kind]()}</option>}</For>
        </select>
      </label>
      <div class="field-grid">
        <label>
          {m.source()}
          <input
            type="url"
            name="sourceUrl"
            required={props.requireSource}
            maxlength={2048}
            value={props.record?.sourceUrl ?? ""}
          />
        </label>
        <label>
          {m.checked_at()}
          <input
            type="date"
            name="checkedAt"
            required={props.requireSource}
            value={props.record?.checkedAt ?? ""}
          />
        </label>
      </div>
      <div class="field-grid">
        <label>
          {m.deadline()}
          <select
            name="deadlineState"
            value={deadlineState()}
            onChange={(event) => setDeadline(event.currentTarget.value as Fields["deadlineState"])}
          >
            <option value="unklar">{m.unknown()}</option>
            <option value="bekannt">{m.known()}</option>
            <option value="laufend">{m.ongoing()}</option>
          </select>
        </label>
        <label hidden={deadlineState() !== "bekannt"}>
          {m.deadline_date()}
          <input
            type="date"
            name="deadline"
            required={deadlineState() === "bekannt"}
            disabled={deadlineState() !== "bekannt"}
            value={props.record?.deadline ?? ""}
          />
        </label>
      </div>
      <label>
        {m.amount()}
        <select
          name="amountState"
          value={amountState()}
          onChange={(event) => setAmount(event.currentTarget.value as Fields["amountState"])}
        >
          <option value="unklar">{m.unknown()}</option>
          <option value="bekannt">{m.known()}</option>
        </select>
      </label>
      <div hidden={amountState() !== "bekannt"}>
        <p class="hint" id="amount-hint">
          {m.amount_hint()}
        </p>
        <div class="field-grid">
          <label>
            {m.amount_from()}
            <input
              name="amountFrom"
              inputmode="decimal"
              maxlength={24}
              aria-describedby="amount-hint"
              value={germanEuros(props.record?.amountFromCents)}
            />
          </label>
          <label>
            {m.amount_to()}
            <input
              name="amountTo"
              inputmode="decimal"
              maxlength={24}
              aria-describedby="amount-hint"
              value={germanEuros(props.record?.amountToCents)}
            />
          </label>
        </div>
      </div>
      <label>
        {m.rationale()}
        <textarea
          name="rationale"
          required={props.requireCore && props.requireSource}
          rows={3}
          maxlength={1000}
          value={props.record?.rationale ?? ""}
        />
      </label>
    </>
  );
};

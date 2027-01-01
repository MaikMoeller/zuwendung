import { Link, useRouter } from "@tanstack/solid-router";
import {
  actionsClass,
  Button,
  buttonClass,
  controlClass,
  errorClass,
  formClass,
  labelClass,
  linkClass,
  typedTextClass,
} from "@zuwendung/ui";
import type { Element } from "solid-js";
import { createSignal, For, flush, Show } from "solid-js";
import { api } from "./api.ts";
import {
  type Case,
  type CaseStatus,
  type History,
  type Lead,
  type LeadStatus,
  writeError,
} from "./funding.ts";
import { FundingForm } from "./funding-form.tsx";
import { HistoryEntries } from "./history.tsx";
import { m } from "./paraglide/messages.js";
import { RecordFacts } from "./record-facts.tsx";

const focusHeading = () => {
  flush();
  document.getElementById("funding-heading")?.focus();
};

type Choice = { status: LeadStatus | CaseStatus; label: () => string; withReason?: boolean };

const choices = (row: Lead | Case): Choice[] => {
  if ("rejectionReason" in row) {
    // Following is its own form on the programme page, it asks for idea and deadline.
    if (row.status === "neu") return [{ status: "abgelehnt", label: m.reject, withReason: true }];
    return row.status === "abgelehnt" ? [{ status: "neu", label: m.restore_lead }] : [];
  }
  if (row.status === "entwurf")
    return [{ status: "verworfen", label: m.discard, withReason: true }];
  if (row.status === "verworfen") return [{ status: "entwurf", label: m.restore_case }];
  if (row.status === "eingereicht")
    return [
      { status: "bewilligt", label: m.approve_external },
      { status: "abgelehnt", label: m.reject_external },
    ];
  return row.status === "bewilligt" ? [{ status: "abgeschlossen", label: m.close_external }] : [];
};

/** Loads the current state in place. False if that failed. */
type Refresh = (() => Promise<boolean>) | undefined;

const StatusActions = (props: {
  group: "treffer" | "akten";
  row: Lead | Case;
  refresh: Refresh;
}) => {
  const router = useRouter();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [conflict, setConflict] = createSignal(false);
  // Closing with open obligations is allowed, but worth a hint.
  const [open, setOpen] = createSignal<{ id: string; title: string }[]>([]);
  const endpoint = () => `/${props.group}/${encodeURIComponent(props.row.id)}`;
  const update = async (choice: Choice, reason?: string) => {
    if (busy()) return;
    setBusy(true);
    setError("");
    setConflict(false);
    try {
      const result = await api<{ openObligations?: { id: string; title: string }[] }>(
        `${endpoint()}/status`,
        "POST",
        { status: choice.status, version: props.row.version, reason },
      );
      if (!result.ok) {
        setError(writeError(result.error));
        setConflict(result.status === 409);
        return;
      }
      setOpen(result.data.openObligations ?? []);
      if (props.refresh) {
        if (!(await props.refresh())) return void setError(m.saved_not_loaded());
      } else {
        await router.invalidate();
      }
      // Input that just lost its field has the focus and must keep it.
      if (document.activeElement?.id !== "eingaben") focusHeading();
    } catch {
      setError(m.error_generic());
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <p role="status">
        {open().length
          ? m.closed_with_open({
              names: open()
                .map(({ title }) => title)
                .join(", "),
            })
          : ""}
      </p>
      <Show when={choices(props.row).length}>
        <section
          class="mb-8 grid grid-cols-1 min-w-0 gap-4 *:[button]:justify-self-start"
          aria-label={m.status()}
        >
          <div class={actionsClass}>
            <For each={choices(props.row).filter((choice) => !choice.withReason)}>
              {(choice) => (
                <Button disabled={busy()} onClick={() => void update(choice)}>
                  {choice.label()}
                </Button>
              )}
            </For>
          </div>
          {/* Keyed by status, so a reload keeps the typed reason. */}
          <For
            each={choices(props.row).filter((choice) => choice.withReason)}
            keyed={(choice) => choice.status}
          >
            {(choice) => (
              <form
                class={formClass}
                onSubmit={(event) => {
                  event.preventDefault();
                  const reason = new FormData(event.currentTarget).get("reason");
                  if (typeof reason === "string") void update(choice(), reason);
                }}
              >
                <label class={labelClass}>
                  {m.reason()}
                  <textarea class={controlClass} name="reason" required maxlength={1000} rows={2} />
                </label>
                <Button type="submit" disabled={busy()}>
                  {choice().label()}
                </Button>
              </form>
            )}
          </For>
          <Show when={error()}>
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
              {error()}
            </p>
          </Show>
          <Show when={conflict()}>
            <a class={linkClass} href={endpoint()} target="_blank" rel="noopener">
              {m.current_record()}
            </a>
          </Show>
        </section>
      </Show>
    </>
  );
};

export const FundingDetail = (props: {
  group: "treffer" | "akten";
  row: Lead | Case;
  today: string;
  history?: History[];
  top?: Element;
  /** Sections of a case between its status and its history. */
  children?: Element;
  /** Used instead of the router by pages whose input must survive a reload. */
  refresh?: Refresh;
  /** Tells whether the form for the record itself is open. */
  onEditing?: (open: boolean) => void;
}) => {
  const router = useRouter();
  const [editing, setEditing] = createSignal(false);
  const openForm = (open: boolean) => {
    setEditing(open);
    props.onEditing?.(open);
  };
  const [saved, setSaved] = createSignal(false);
  const lead = () => ("rejectionReason" in props.row ? props.row : undefined);
  const entry = () => ("trefferId" in props.row ? props.row : undefined);
  const reason = () => lead()?.rejectionReason ?? entry()?.discardReason;

  const [revoked, setRevoked] = createSignal(false);
  const onSaved = async (_id: string, approvalRevoked?: boolean) => {
    setRevoked(Boolean(approvalRevoked));
    // A failed refresh is explained by the page itself.
    if (props.refresh) await props.refresh();
    else await router.invalidate();
    openForm(false);
    setSaved(true);
    focusHeading();
  };

  return (
    <>
      <h1
        class="text-balance font-semibold font-title text-[1.75rem]/[2.125rem] wrap-anywhere md:text-2xl"
        id="funding-heading"
        tabindex={-1}
      >
        {props.row.name}
      </h1>
      {props.top}
      <Show when={entry()?.external}>
        <p>{m.external_case()}</p>
      </Show>
      <div class={actionsClass}>
        <Show when={entry()?.trefferId}>
          {(id) => (
            <Link class={linkClass} to="/treffer/$id" params={{ id: id() }}>
              {m.open_lead()}
            </Link>
          )}
        </Show>
      </div>
      <Show when={entry()}>
        {(current) => (
          <p>
            <Link
              class={buttonClass({ variant: "ghost" })}
              to="/akten/$id/antrag"
              params={{ id: current().id }}
            >
              {m.open_application()}
            </Link>
          </p>
        )}
      </Show>
      <RecordFacts row={props.row} today={props.today} />
      <Show when={reason()}>
        <p class={typedTextClass}>
          <strong>{m.reason()}</strong> {reason()}
        </p>
      </Show>
      <Show when={entry()}>
        {(current) => (
          <section
            class="mb-8 grid grid-cols-1 min-w-0 gap-4 *:[button]:justify-self-start"
            aria-labelledby="record-notes"
          >
            <h2 class="font-semibold text-xl wrap-anywhere" id="record-notes" tabindex={-1}>
              {m.notes()}
            </h2>
            <p class={typedTextClass}>{current().notes || m.no_notes()}</p>
          </section>
        )}
      </Show>
      <Show when={entry() || lead()?.status === "neu"}>
        <Show
          when={editing()}
          fallback={
            <Button
              onClick={() => {
                setSaved(false);
                setRevoked(false);
                openForm(true);
              }}
            >
              {m.edit_details()}
            </Button>
          }
        >
          <FundingForm
            group={props.group}
            record={props.row}
            onSaved={onSaved}
            onCancel={() => {
              openForm(false);
              focusHeading();
            }}
          />
        </Show>
        <p role="status">
          {saved() ? m.saved() : ""} {revoked() ? m.approval_revoked_notice() : ""}
        </p>
      </Show>
      <Show when={!editing()}>
        <StatusActions group={props.group} row={props.row} refresh={props.refresh} />
      </Show>
      {props.children}
      <Show when={props.history}>{(history) => <HistoryEntries entries={history()} />}</Show>
    </>
  );
};

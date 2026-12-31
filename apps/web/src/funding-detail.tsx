import { Link, useRouter } from "@tanstack/solid-router";
import type { Element } from "solid-js";
import { createSignal, For, flush, Show } from "solid-js";
import { api } from "./api.ts";
import { fitHistoryLabels } from "./fit/history.ts";

import {
  type Case,
  type CaseStatus,
  type History,
  type Lead,
  type LeadStatus,
  statusLabel,
  statusRequest,
  timestampLabel,
  writeError,
} from "./funding.ts";
import { FundingForm } from "./funding-form.tsx";
import { RecordFacts } from "./funding-list.tsx";
import { m } from "./paraglide/messages.js";

const focusHeading = () => {
  flush();
  document.getElementById("funding-heading")?.focus();
};

const historyLabels: Record<string, () => string> = {
  akte_created: m.history_created,
  akte_followed: m.history_followed,
  akte_status: m.history_status,
  treffer_created: m.history_lead_created,
  treffer_updated: m.history_changed,
  antrag_updated: m.history_application_changed,
  antrag_approved: m.history_approved,
  antrag_revoked: m.history_revoked,
  antrag_sending: m.history_sending,
  akte_assigned: m.history_assigned,
  frist_created: m.history_entry_created,
  frist_updated: m.history_entry_updated,
  frist_done: m.history_entry_done,
  frist_reopened: m.history_entry_reopened,
  frist_removed: m.history_entry_removed,
  bescheid_updated: m.history_notice,
  pflicht_created: m.history_obligation_created,
  pflicht_updated: m.history_obligation_updated,
  pflicht_fulfilled: m.history_obligation_fulfilled,
  pflicht_reopened: m.history_obligation_reopened,
  pflicht_removed: m.history_obligation_removed,
  bericht_updated: m.history_report_changed,
  bericht_approved: m.history_report_approved,
  bericht_revoked: m.history_revoked,
  bericht_sending: m.history_sending,
  grant_plan_updated: m.history_plan,
  allocation_proposed: m.history_allocation_proposed,
  allocation_confirmed: m.history_allocation_confirmed,
  allocation_updated: m.history_allocation_updated,
  allocation_removed: m.history_allocation_removed,
  ...fitHistoryLabels,
};

/** Delivery entries carry the state of a mail, not of the case. */
const deliveryLabels: Record<string, () => string> = {
  sent: m.history_sent,
  failed: m.history_send_failed,
  uncertain: m.history_send_uncertain,
};

const historyText = (entry: History) => {
  if (entry.action === "treffer_status") {
    if (entry.details?.status === "neu") return m.history_lead_restored();
    if (entry.details?.status === "abgelehnt") return m.history_lead_rejected();
    if (entry.details?.status === "verfolgt") return m.history_lead_followed();
  }
  const delivery = deliveryLabels[entry.details?.status ?? ""];
  if (entry.action === "antrag_delivery" && delivery) return delivery();
  if (entry.action === "bericht_delivery" && delivery) return delivery();
  if (entry.action === "antrag_delivery_resolved" || entry.action === "bericht_delivery_resolved")
    return entry.details?.status === "sent" ? m.history_arrived() : m.history_not_arrived();
  return (historyLabels[entry.action] ?? m.history_status)();
};

type Choice = { status: LeadStatus | CaseStatus; label: () => string; withReason?: boolean };

const choices = (row: Lead | Case): Choice[] => {
  if ("rejectionReason" in row) {
    if (row.status === "neu")
      return [
        { status: "verfolgt", label: m.follow },
        { status: "abgelehnt", label: m.reject, withReason: true },
      ];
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
  today: string;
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
      const [path, body] = statusRequest(props.row, choice.status, reason, props.today);
      const result = await api<{
        akteId?: string;
        openObligations?: { id: string; title: string }[];
      }>(`${endpoint()}/${path}`, "POST", body);
      if (!result.ok) {
        setError(writeError(result.error));
        setConflict(result.status === 409);
        return;
      }
      setOpen(result.data.openObligations ?? []);
      if (props.refresh) {
        if (!(await props.refresh())) return void setError(m.saved_not_loaded());
      } else if (result.data.akteId) {
        await router.navigate({ to: "/akten/$id", params: { id: result.data.akteId } });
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
        <section class="panel" aria-label={m.status()}>
          <div class="record-actions">
            <For each={choices(props.row).filter((choice) => !choice.withReason)}>
              {(choice) => (
                <button type="button" disabled={busy()} onClick={() => void update(choice)}>
                  {choice.label()}
                </button>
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
                onSubmit={(event) => {
                  event.preventDefault();
                  const reason = new FormData(event.currentTarget).get("reason");
                  if (typeof reason === "string") void update(choice(), reason);
                }}
              >
                <label>
                  {m.reason()}
                  <textarea name="reason" required maxlength={1000} rows={2} />
                </label>
                <button type="submit" disabled={busy()}>
                  {choice().label()}
                </button>
              </form>
            )}
          </For>
          <Show when={error()}>
            <p
              class="error"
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
            <a href={endpoint()} target="_blank" rel="noopener">
              {m.current_record()}
            </a>
          </Show>
        </section>
      </Show>
    </>
  );
};

const historyActor = (entry: History) =>
  entry.details?.accessName
    ? m.history_via_access({ person: entry.actorName, access: entry.details.accessName })
    : entry.actorName;

const caseStatus = (entry: History) => {
  const status = entry.details?.status;
  return status && Object.hasOwn(statusLabel, status)
    ? statusLabel[status as keyof typeof statusLabel]
    : undefined;
};

export const HistoryEntries = (props: { entries: History[] }) => (
  <section class="panel" aria-labelledby="history">
    <h2 id="history">{m.history()}</h2>
    <Show when={props.entries.length} fallback={<p>{m.history_empty()}</p>}>
      <ol class="history-list">
        <For each={props.entries} keyed={(entry) => entry.id}>
          {(entry) => (
            <li>
              <strong>
                {m.history_entry({
                  actor: historyActor(entry()),
                  date: timestampLabel(entry().timestamp),
                })}
              </strong>
              <Show when={entry().action !== "akte_updated"}>
                <p>{historyText(entry())}</p>
              </Show>
              <Show when={entry().details?.title}>
                <p class="record-text">{entry().details?.title}</p>
              </Show>
              <Show
                when={
                  !["antrag_updated", "bericht_updated"].includes(entry().action) &&
                  entry().details?.fieldsChanged
                }
              >
                <p>{m.history_changed()}</p>
              </Show>
              <Show when={entry().details?.notesChanged}>
                <p>{m.history_notes()}</p>
              </Show>
              <Show when={caseStatus(entry())}>{(status) => <p>{status()()}</p>}</Show>
              <Show when={entry().details?.reason}>
                <p class="record-text">{entry().details?.reason}</p>
              </Show>
            </li>
          )}
        </For>
      </ol>
    </Show>
  </section>
);

export const FundingDetail = (props: {
  group: "treffer" | "akten";
  row: Lead | Case;
  today: string;
  akten?: { id: string }[] | undefined;
  history?: History[];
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
      <h1 id="funding-heading" tabindex={-1}>
        {props.row.name}
      </h1>
      <Show when={entry()?.external}>
        <p>{m.external_case()}</p>
      </Show>
      <div class="record-actions">
        <For each={props.akten}>
          {(entry) => (
            <Link to="/akten/$id" params={{ id: entry.id }}>
              {m.open_case()}
            </Link>
          )}
        </For>
        <Show when={entry()?.trefferId}>
          {(id) => (
            <Link to="/treffer/$id" params={{ id: id() }}>
              {m.open_lead()}
            </Link>
          )}
        </Show>
      </div>
      <Show when={entry()}>
        {(current) => (
          <p>
            <Link class="action-link" to="/akten/$id/antrag" params={{ id: current().id }}>
              {m.open_application()}
            </Link>
          </p>
        )}
      </Show>
      <RecordFacts row={props.row} today={props.today} />
      <Show when={reason()}>
        <p class="record-text">
          <strong>{m.reason()}</strong> {reason()}
        </p>
      </Show>
      <Show when={entry()}>
        {(current) => (
          <section class="panel" aria-labelledby="record-notes">
            <h2 id="record-notes">{m.notes()}</h2>
            <p class="record-text">{current().notes || m.no_notes()}</p>
          </section>
        )}
      </Show>
      <Show when={entry() || lead()?.status === "neu"}>
        <Show
          when={editing()}
          fallback={
            <button
              type="button"
              onClick={() => {
                setSaved(false);
                setRevoked(false);
                openForm(true);
              }}
            >
              {m.edit_details()}
            </button>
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
        <StatusActions
          group={props.group}
          row={props.row}
          refresh={props.refresh}
          today={props.today}
        />
      </Show>
      {props.children}
      <Show when={props.history}>{(history) => <HistoryEntries entries={history()} />}</Show>
    </>
  );
};

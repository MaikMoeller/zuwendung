import { typedTextClass } from "@zuwendung/ui";
import { For, Show } from "solid-js";
import { fitHistoryLabels } from "./fit/history.ts";
import { type History, statusLabel, timestampLabel } from "./funding.ts";
import { m } from "./paraglide/messages.js";
import { changeLabels } from "./search/words.ts";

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

const historyTitle = (entry: History) => {
  const title = entry.details?.title;
  return title && entry.action.startsWith("aenderung_") && Object.hasOwn(changeLabels, title)
    ? changeLabels[title as keyof typeof changeLabels]()
    : title;
};

export const HistoryEntries = (props: { entries: History[] }) => (
  <section
    class="mb-8 grid grid-cols-1 min-w-0 gap-4 *:[button]:justify-self-start"
    aria-labelledby="history"
  >
    <h2 class="font-semibold text-xl wrap-anywhere" id="history">
      {m.history()}
    </h2>
    <Show when={props.entries.length} fallback={<p>{m.history_empty()}</p>}>
      <ol class="grid grid-cols-1 gap-3 text-sm wrap-anywhere">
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
                <p class={typedTextClass}>{historyTitle(entry())}</p>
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
                <p class={typedTextClass}>{entry().details?.reason}</p>
              </Show>
            </li>
          )}
        </For>
      </ol>
    </Show>
  </section>
);

import type { Element } from "solid-js";
import { For, Show } from "solid-js";
import { priorityLabels } from "../fit/words.ts";
import { deadlineLabel, type RecordSummary } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { shortAmount } from "./labels.ts";
import { FitBadges, type Group, IdeaCounts, RecordLink, StatusBadge } from "./parts.tsx";

const Head = (props: { end?: boolean; children: Element }) => (
  <th
    scope="col"
    class={`whitespace-nowrap border-border border-b px-3 py-2 font-medium text-muted-foreground first:pl-0 last:pr-0 ${props.end ? "text-right" : "text-left"}`}
  >
    {props.children}
  </th>
);

// Long names may break anywhere. Short values never do, so their columns stay wide enough.
const short = "wrap-normal";
const cell = "border-border border-b px-3 py-3 align-top first:pl-0 last:pr-0";

const Priority = (props: { row: RecordSummary }) => (
  <>
    <Show
      when={props.row.fit?.priority}
      fallback={<span class="text-muted-foreground">{m.priority_unset()}</span>}
    >
      {(entry) => <>{priorityLabels[entry().priority]()}</>}
    </Show>
    <Show when={props.row.fit?.priorityProposal}>
      {(entry) => (
        <span class="block text-info">
          {m.proposal_value({ value: priorityLabels[entry().priority]() })}
        </span>
      )}
    </Show>
  </>
);

/** The same records where there is room to compare them */
export const RecordTable = (props: {
  group: Group;
  rows: RecordSummary[];
  today: string;
  status: boolean;
}) => {
  const leads = () => props.group === "treffer";
  return (
    <div class="overflow-x-auto">
      <table class="w-full border-collapse text-sm">
        <thead>
          <tr>
            <Head>{leads() ? m.table_lead() : m.table_case()}</Head>
            <Show when={props.status}>
              <Head>{m.status()}</Head>
            </Show>
            <Show when={leads()}>
              <Head>{m.fit_title()}</Head>
              <Head>{m.priority_title()}</Head>
            </Show>
            <Head>{m.deadline()}</Head>
            <Head end>{m.amount()}</Head>
          </tr>
        </thead>
        <tbody>
          <For each={props.rows} keyed={(row) => row.id}>
            {(row) => (
              <tr class="hover:bg-muted">
                <td class={`w-2/5 ${cell}`}>
                  <RecordLink
                    group={props.group}
                    id={row().id}
                    class="block min-h-11 rounded-sm hover:underline"
                  >
                    <span class="block font-semibold text-base">{row().name}</span>
                    <span class="block text-muted-foreground">
                      {row().giver ?? m.giver_unknown()}
                    </span>
                  </RecordLink>
                </td>
                <Show when={props.status}>
                  <td class={cell}>
                    <StatusBadge status={row().status} />
                  </td>
                </Show>
                <Show when={leads()}>
                  <td class={cell}>
                    <Show when={row().fit}>
                      {(fit) => (
                        <>
                          <span class="flex flex-wrap gap-1.5">
                            <FitBadges fit={fit()} />
                          </span>
                          <IdeaCounts fit={fit()} />
                        </>
                      )}
                    </Show>
                  </td>
                  <td class={`${short} ${cell}`}>
                    <Priority row={row()} />
                  </td>
                </Show>
                <td class={`tabular-nums ${short} ${cell}`}>{deadlineLabel(row(), props.today)}</td>
                <td class={`text-right tabular-nums ${short} ${cell}`}>{shortAmount(row())}</td>
              </tr>
            )}
          </For>
        </tbody>
      </table>
    </div>
  );
};

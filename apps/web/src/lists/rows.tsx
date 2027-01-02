import { Badge, Icon, List, rowClass } from "@zuwendung/ui";
import { ChevronRight } from "lucide";
import { For, Show } from "solid-js";
import { priorityLabels } from "../fit/words.ts";
import type { RecordSummary } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { factLine } from "./labels.ts";
import { FitBadges, type Group, IdeaCounts, RecordLink, StatusBadge } from "./parts.tsx";

const Priority = (props: { row: RecordSummary }) => (
  <>
    <Show when={props.row.fit?.priority}>
      {(entry) => <Badge>{m.priority_badge({ value: priorityLabels[entry().priority]() })}</Badge>}
    </Show>
    <Show when={props.row.fit?.priorityProposal}>
      {(entry) => (
        <Badge tone="info">
          {m.priority_suggested({ value: priorityLabels[entry().priority]() })}
        </Badge>
      )}
    </Show>
  </>
);

/** Leads or cases as rows, each of them one link */
export const RecordRows = (props: {
  group: Group;
  rows: RecordSummary[];
  today: string;
  /** Leads show their status only where the list mixes them. */
  status: boolean;
}) => (
  <List>
    <For each={props.rows} keyed={(row) => row.id}>
      {(row) => (
        <li>
          <RecordLink group={props.group} id={row().id} class={rowClass}>
            <span class="min-w-0 grow">
              <span class="block font-semibold">{row().name}</span>
              <span class="block">
                <span class="block text-muted-foreground text-sm">
                  {row().giver ?? m.giver_unknown()}
                </span>
                <span class="block text-muted-foreground text-sm tabular-nums">
                  {factLine(row(), props.today)}
                </span>
                <span class="mt-1.5 flex flex-wrap gap-1.5 empty:hidden">
                  <Show when={props.status}>
                    <StatusBadge status={row().status} />
                  </Show>
                  <Show when={row().fit}>{(fit) => <FitBadges fit={fit()} />}</Show>
                  <Priority row={row()} />
                </span>
                <Show when={row().fit}>{(fit) => <IdeaCounts fit={fit()} />}</Show>
              </span>
            </span>
            <Icon icon={ChevronRight} class="text-muted-foreground" />
          </RecordLink>
        </li>
      )}
    </For>
  </List>
);

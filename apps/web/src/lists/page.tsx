import { Link } from "@tanstack/solid-router";
import { Button, buttonClass, Icon, PageHead, SelectField, StateMessage } from "@zuwendung/ui";
import { Folder, Inbox, ListFilter, Plus } from "lucide";
import { For, Show } from "solid-js";
import { type RecordSummary, statusLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import type { Group } from "./parts.tsx";
import { RecordRows } from "./rows.tsx";
import { RecordTable } from "./table.tsx";
import { createWide } from "./wide.ts";

type Status = keyof typeof statusLabel;
type Props = {
  group: Group;
  rows: RecordSummary[];
  today: string;
  statuses: readonly Status[];
  /** What the list shows without a choice */
  first: Status;
  status: Status;
  onFilter: (status: string) => void;
};

/** Nothing there at all, or nothing with this status: each has its own next step. */
const Empty = (props: Pick<Props, "group" | "status" | "first" | "onFilter">) => {
  const leads = () => props.group === "treffer";
  return (
    <Show
      when={props.status === props.first || props.status === "all"}
      fallback={
        <StateMessage icon={ListFilter} title={m.filter_empty_title()} text={m.filter_empty_text()}>
          <Button onClick={() => props.onFilter("all")}>{m.filter_show_all()}</Button>
        </StateMessage>
      }
    >
      <StateMessage
        icon={leads() ? Inbox : Folder}
        title={leads() ? m.leads_empty_title() : m.cases_empty_title()}
        text={leads() ? m.leads_empty_text() : m.cases_empty_text()}
      >
        <Link to={leads() ? "/suche" : "/treffer"} class={buttonClass()}>
          {leads() ? m.leads_open_search() : m.cases_view_leads()}
        </Link>
      </StateMessage>
    </Show>
  );
};

export const RecordsPage = (props: Props) => {
  const leads = () => props.group === "treffer";
  const wide = createWide();
  /** One chosen status is the same in every row, so only mixed lists repeat it. */
  const mixed = () => props.status === "all" || props.status === "active";
  return (
    <div data-page>
      <PageHead title={leads() ? m.leads() : m.cases()}>
        <Link
          to={leads() ? "/treffer/neu" : "/akten/neu"}
          class={buttonClass({ variant: "primary" })}
        >
          <Icon icon={Plus} />
          {leads() ? m.new_lead() : m.new_case()}
        </Link>
      </PageHead>
      <div class="my-4 max-w-72">
        <SelectField
          label={m.status()}
          value={props.status}
          onChange={(event) => {
            // The address decides, so the field waits for it.
            const select = event.currentTarget;
            const requested = select.value;
            select.value = props.status;
            props.onFilter(requested);
          }}
        >
          <For each={props.statuses}>
            {(status) => <option value={status}>{statusLabel[status]()}</option>}
          </For>
        </SelectField>
      </div>
      <Show
        when={props.rows.length}
        fallback={
          <Empty
            group={props.group}
            status={props.status}
            first={props.first}
            onFilter={props.onFilter}
          />
        }
      >
        <Show
          when={wide()}
          fallback={
            <RecordRows
              group={props.group}
              rows={props.rows}
              today={props.today}
              status={mixed()}
            />
          }
        >
          <RecordTable group={props.group} rows={props.rows} today={props.today} status={mixed()} />
        </Show>
      </Show>
    </div>
  );
};

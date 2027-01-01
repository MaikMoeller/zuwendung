import { Link } from "@tanstack/solid-router";
import { buttonClass, hintClass, List, linkTargetClass, StateMessage } from "@zuwendung/ui";
import { ClipboardList, Folder, Inbox } from "lucide";
import { For, Show } from "solid-js";
import { Section } from "../antrag/parts.tsx";
import { dateLabel, germanEuros, statusLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import type { GiverData } from "./load.ts";

export const GiverRecords = (props: { data: GiverData }) => (
  <Section id="geber-vorgaenge" title={m.giver_records()}>
    <p>{m.giver_granted({ amount: germanEuros(props.data.grantedCents) || "0,00" })}</p>
    <Show when={props.data.grantsUnknown}>
      <p>
        <strong>{m.unknown()}</strong>:{" "}
        {m.giver_grants_unknown({ count: props.data.grantsUnknown })}
      </p>
    </Show>
    <h3 class="font-semibold wrap-anywhere">{m.giver_programs()}</h3>
    <Show
      when={props.data.programs.length}
      fallback={
        <StateMessage icon={Inbox} title={m.giver_no_programs()}>
          <Link class={buttonClass()} to="/treffer/neu">
            {m.new_lead()}
          </Link>
        </StateMessage>
      }
    >
      <List>
        <For each={props.data.programs} keyed={(program) => program.id}>
          {(program) => (
            <li class="flex min-w-0 flex-wrap items-center justify-between gap-3 px-4 py-3 wrap-anywhere">
              <Link class={linkTargetClass} to="/treffer/$id" params={{ id: program().id }}>
                {program().name}
              </Link>
              <span class={hintClass}>{statusLabel[program().status]()}</span>
            </li>
          )}
        </For>
      </List>
    </Show>
    <h3 class="font-semibold wrap-anywhere">{m.cases()}</h3>
    <Show
      when={props.data.akten.length}
      fallback={
        <StateMessage icon={Folder} title={m.giver_no_cases()}>
          <Link class={buttonClass()} to="/akten">
            {m.cases()}
          </Link>
        </StateMessage>
      }
    >
      <List>
        <For each={props.data.akten} keyed={(akte) => akte.id}>
          {(akte) => (
            <li class="flex min-w-0 flex-wrap items-center justify-between gap-3 px-4 py-3 wrap-anywhere">
              <Link class={linkTargetClass} to="/akten/$id" params={{ id: akte().id }}>
                {akte().name}
              </Link>
              <span class={hintClass}>{statusLabel[akte().status]()}</span>
            </li>
          )}
        </For>
      </List>
    </Show>
    <h3 class="font-semibold wrap-anywhere">{m.giver_open_duties()}</h3>
    <Show
      when={props.data.openObligations.length}
      fallback={
        <StateMessage icon={ClipboardList} title={m.giver_no_duties()}>
          <Link class={buttonClass()} to="/fristen">
            {m.schedule_title()}
          </Link>
        </StateMessage>
      }
    >
      <List>
        <For each={props.data.openObligations} keyed={(duty) => duty.id}>
          {(duty) => (
            <li class="flex min-w-0 flex-wrap items-center justify-between gap-3 px-4 py-3 wrap-anywhere">
              <Link class={linkTargetClass} to="/akten/$id" params={{ id: duty().akteId }}>
                {duty().title}
              </Link>
              <span class={hintClass}>
                {duty().due === null ? m.unknown() : dateLabel(duty().due ?? "")}
              </span>
            </li>
          )}
        </For>
      </List>
    </Show>
  </Section>
);

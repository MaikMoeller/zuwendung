import { Link } from "@tanstack/solid-router";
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
    <h3>{m.giver_programs()}</h3>
    <Show when={props.data.programs.length} fallback={<p>{m.giver_no_programs()}</p>}>
      <ul class="entries">
        <For each={props.data.programs} keyed={(program) => program.id}>
          {(program) => (
            <li>
              <Link to="/treffer/$id" params={{ id: program().id }}>
                {program().name}
              </Link>
              <span class="hint">{statusLabel[program().status]()}</span>
            </li>
          )}
        </For>
      </ul>
    </Show>
    <h3>{m.cases()}</h3>
    <Show when={props.data.akten.length} fallback={<p>{m.giver_no_cases()}</p>}>
      <ul class="entries">
        <For each={props.data.akten} keyed={(akte) => akte.id}>
          {(akte) => (
            <li>
              <Link to="/akten/$id" params={{ id: akte().id }}>
                {akte().name}
              </Link>
              <span class="hint">{statusLabel[akte().status]()}</span>
            </li>
          )}
        </For>
      </ul>
    </Show>
    <h3>{m.giver_open_duties()}</h3>
    <Show when={props.data.openObligations.length} fallback={<p>{m.giver_no_duties()}</p>}>
      <ul class="entries">
        <For each={props.data.openObligations} keyed={(duty) => duty.id}>
          {(duty) => (
            <li>
              <Link to="/akten/$id" params={{ id: duty().akteId }}>
                {duty().title}
              </Link>
              <span class="hint">
                {duty().due === null ? m.unknown() : dateLabel(duty().due ?? "")}
              </span>
            </li>
          )}
        </For>
      </ul>
    </Show>
  </Section>
);

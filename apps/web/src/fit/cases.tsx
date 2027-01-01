import { Link } from "@tanstack/solid-router";
import { linkTargetClass, typedTextClass } from "@zuwendung/ui";
import { For, Show } from "solid-js";
import { Section } from "../antrag/parts.tsx";
import type { Work } from "../deadlines/work.ts";
import { deadlineLabel, statusLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { NewEntry } from "./editing.tsx";
import { FollowForm } from "./follow.tsx";
import type { ProgramData } from "./load.ts";

type Props = {
  work: Work;
  data: ProgramData;
  /** Offers one more case next to those that are running. */
  again: boolean;
};

const CaseList = (props: { data: ProgramData }) => {
  const idea = (id: string | null) => props.data.ideas.find((entry) => entry.id === id);
  return (
    <Show when={props.data.akten.length} fallback={<p>{m.cases_none()}</p>}>
      <ul class="grid grid-cols-1">
        <For each={props.data.akten} keyed={(entry) => entry.id}>
          {(entry) => (
            <li class="grid grid-cols-1 gap-3 border-border border-t py-3 wrap-anywhere">
              <h3 class={typedTextClass}>
                <Link class={linkTargetClass} to="/akten/$id" params={{ id: entry().id }}>
                  {entry().name}
                </Link>
              </h3>
              <p>
                <strong>{statusLabel[entry().status]()}</strong> · {m.deadline()}:{" "}
                {deadlineLabel(entry(), props.data.today)}
              </p>
              <p class={typedTextClass}>
                <Show when={idea(entry().ideaId)} fallback={m.case_without_idea()}>
                  {(found) => (
                    <Link class={linkTargetClass} to="/ideen/$id" params={{ id: found().id }}>
                      {m.case_idea({ title: found().title })}
                    </Link>
                  )}
                </Show>
              </p>
            </li>
          )}
        </For>
      </ul>
    </Show>
  );
};

export const CasesSection = (props: Props) => (
  <Section id="akten" title={m.cases_section()}>
    <CaseList data={props.data} />
    <Show when={props.again}>
      <NewEntry id="akte-neu" label={m.follow_again()}>
        {(close) => (
          <FollowForm work={props.work} data={props.data} focusId="akten" close={() => close()} />
        )}
      </NewEntry>
    </Show>
  </Section>
);

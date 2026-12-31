import { For, Show } from "solid-js";
import { m } from "../paraglide/messages.js";
import type { Counts, Summary } from "./types.ts";
import { priorityLabels } from "./words.ts";

export const countsText = (counts: Counts) => {
  const text = m.fit_counts({
    met: counts.erfuellt,
    unclear: counts.unklar,
    excluded: counts.ausschluss,
  });
  return counts.vorschlaege ? `${text} ${m.fit_proposals({ count: counts.vorschlaege })}` : text;
};

/** Priority and the numbers of one programme in the list. */
export const ListSummary = (props: { fit: Summary }) => (
  <>
    <p>
      {m.priority_title()}:{" "}
      <strong>
        {props.fit.priority ? priorityLabels[props.fit.priority.priority]() : m.priority_none()}
      </strong>
      <Show when={props.fit.priorityProposal}>
        {(proposal) => <> · {m.proposal_value({ value: priorityLabels[proposal().priority]() })}</>}
      </Show>
    </p>
    <p class="hint">
      {m.fit_without_idea()}: {countsText(props.fit.counts)}
    </p>
    <For each={props.fit.ideas} keyed={(idea) => idea.id}>
      {(idea) => (
        <p class="hint record-text">
          {m.fit_with_idea({ title: idea().title })}: {countsText(idea().counts)}
        </p>
      )}
    </For>
  </>
);

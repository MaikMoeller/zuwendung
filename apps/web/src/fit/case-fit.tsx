import { Link } from "@tanstack/solid-router";
import { errorClass, hintClass, linkTargetClass, typedTextClass } from "@zuwendung/ui";
import { For, Show } from "solid-js";
import { Section, validLabel } from "../antrag/parts.tsx";
import { timestampLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { conditionRank, countsText } from "./counts.ts";
import type { Assessment, CaseFit, Condition } from "./types.ts";
import { documentLabels, kindLabels, ratingLabels } from "./words.ts";

const Rated = (props: { entry: Assessment }) => (
  <>
    <Show when={props.entry.state === "vorschlag"}>
      <p>
        <strong>{m.rating_proposal()}</strong>
      </p>
    </Show>
    <p>
      <strong>{ratingLabels[props.entry.rating]()}</strong>
    </p>
    <p class={typedTextClass}>{props.entry.reason}</p>
    <p class={hintClass}>
      {m.by_at({ name: props.entry.authorName, date: timestampLabel(props.entry.assessedAt) })}
      <Show when={props.entry.accessName}>
        {(access) => <> · {m.via_access({ access: access() })}</>}
      </Show>
    </p>
    <Show when={props.entry.changedSince}>
      <p>
        <strong>{m.changed_since()}</strong>
      </p>
    </Show>
  </>
);

const ConditionEntry = (props: { condition: Condition }) => {
  const confirmed = () => props.condition.assessments.find((entry) => entry.state === "bestaetigt");
  return (
    <li class="grid grid-cols-1 gap-3 border-border border-t py-4 wrap-anywhere">
      <h3 class={typedTextClass}>{props.condition.text}</h3>
      <p class={`${hintClass} ${typedTextClass}`}>
        {kindLabels[props.condition.kind]()} · {m.condition_source()}: {props.condition.source}
      </p>
      <Show when={props.condition.state === "vorschlag"}>
        <p>
          <strong>{m.proposal()}</strong>
        </p>
      </Show>
      <Show when={!confirmed()}>
        <p>
          <strong>{m.unknown()}</strong> · {m.rating_none()}
        </p>
      </Show>
      <Show
        when={props.condition.state === "bestaetigt" && confirmed()?.rating === "nicht_erfuellt"}
      >
        <p class={errorClass}>{m.exclusion()}</p>
      </Show>
      <For each={props.condition.assessments} keyed={(entry) => entry.id}>
        {(entry) => <Rated entry={entry()} />}
      </For>
    </li>
  );
};

/** Idea, fit and documents of a case. Changes happen on the programme. */
export const CaseFitSections = (props: { fit: CaseFit }) => {
  const sorted = () => {
    const rank = (one: Condition) => conditionRank(one, props.fit.idea?.id ?? null);
    return props.fit.conditions.toSorted((one, two) => rank(one) - rank(two));
  };
  return (
    <>
      <Section id="akte-idee" title={m.case_idea_title()}>
        <Show when={props.fit.idea} fallback={<p>{m.case_without_idea()}</p>}>
          {(idea) => (
            <p class={typedTextClass}>
              <Link class={linkTargetClass} to="/ideen/$id" params={{ id: idea().id }}>
                {idea().title}
              </Link>
            </p>
          )}
        </Show>
      </Section>
      <Section id="akte-passung" title={m.fit_title()}>
        <p class={hintClass}>{m.case_fit_hint()}</p>
        <Show when={props.fit.counts}>{(counts) => <p>{countsText(counts())}</p>}</Show>
        <Show when={props.fit.conditions.length} fallback={<p>{m.condition_empty()}</p>}>
          <ul class="grid grid-cols-1">
            <For each={sorted()} keyed={(entry) => entry.id}>
              {(entry) => <ConditionEntry condition={entry()} />}
            </For>
          </ul>
        </Show>
      </Section>
      <Section id="akte-unterlagen" title={m.documents_title()}>
        <Show when={props.fit.documents.length} fallback={<p>{m.documents_empty()}</p>}>
          <ul class="grid grid-cols-1">
            <For each={props.fit.documents} keyed={(entry) => entry.id}>
              {(entry) => (
                <li class="grid grid-cols-1 gap-3 border-border border-t py-4 wrap-anywhere">
                  <h3 class={typedTextClass}>{entry().name}</h3>
                  <p>
                    <strong>{documentLabels[entry().status]()}</strong>
                  </p>
                  <Show when={entry().fileName}>
                    {(name) => (
                      <p class={typedTextClass}>
                        {name()} · {validLabel(entry().validUntil)}
                      </p>
                    )}
                  </Show>
                  <p class={`${hintClass} ${typedTextClass}`}>
                    {m.condition_source()}: {entry().source}
                  </p>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </Section>
    </>
  );
};

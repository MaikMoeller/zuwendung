import { Link } from "@tanstack/solid-router";
import { Button, controlClass, formClass, hintClass, labelClass, linkClass } from "@zuwendung/ui";
import { createSignal, For, Show } from "solid-js";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { m } from "../paraglide/messages.js";
import { ConditionForm, ConditionList } from "./conditions.tsx";
import { countsText } from "./counts.ts";
import type { ProgramData } from "./load.ts";

type Props = { work: Work; data: ProgramData };

const IdeaLinks = (props: Props) => {
  const action = createWorkAction(props.work);
  const [picked, setPicked] = createSignal("");
  const path = (ideaId: string) =>
    `/treffer/${encodeURIComponent(props.data.row.id)}/ideen/${encodeURIComponent(ideaId)}`;
  const linked = () => props.data.fit.ideas;
  const free = () =>
    props.data.ideas.filter(
      (idea) => idea.archivedAt === null && !linked().some((entry) => entry.id === idea.id),
    );
  const change = async (ideaId: string, method: string) => {
    const errors = { locked: m.idea_link_locked };
    if (await action.send(path(ideaId), method, {}, { errors })) {
      setPicked("");
      focus("ideen-verknuepft");
    }
  };
  return (
    <>
      <h3 class="font-semibold wrap-anywhere" id="ideen-verknuepft" tabindex={-1}>
        {m.ideas_linked()}
      </h3>
      <Show when={linked().length} fallback={<p>{m.ideas_none_linked()}</p>}>
        <ul class="divide-y divide-border rounded-lg border border-border *:flex *:flex-wrap *:items-center *:justify-between *:gap-3 *:px-4 *:py-3 *:wrap-anywhere">
          <For each={linked()} keyed={(idea) => idea.id}>
            {(idea) => (
              <li>
                <Link class={linkClass} to="/ideen/$id" params={{ id: idea().id }}>
                  {idea().title}
                </Link>
                <span class={hintClass}>{countsText(idea().counts)}</span>
                <Button
                  aria-disabled={busyState(action)}
                  onClick={() => void change(idea().id, "DELETE")}
                >
                  {m.idea_unlink({ title: idea().title })}
                </Button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={free().length}>
        <form
          class={formClass}
          aria-label={m.idea_link()}
          onSubmit={(event) => {
            event.preventDefault();
            if (picked()) void change(picked(), "PUT");
          }}
        >
          <label class={labelClass}>
            {m.idea_link_choose()}
            <select
              class={controlClass}
              required
              value={picked()}
              onChange={(event) => setPicked(event.currentTarget.value)}
            >
              <option value="">{m.choose()}</option>
              <For each={free()} keyed={(idea) => idea.id}>
                {(idea) => <option value={idea().id}>{idea().title}</option>}
              </For>
            </select>
          </label>
          <Button type="submit" aria-disabled={busyState(action)}>
            {m.idea_link()}
          </Button>
        </form>
      </Show>
      <Messages action={action} />
    </>
  );
};

export const FitSection = (props: Props) => {
  const [chosen, setChosen] = createSignal("");
  const ideas = () => props.data.fit.ideas;
  const idea = () => ideas().find((entry) => entry.id === chosen()) ?? ideas()[0];
  const path = () => `/treffer/${encodeURIComponent(props.data.row.id)}/bedingungen`;
  return (
    <Section id="passung" title={m.fit_title()}>
      <p>
        <strong>
          {idea() ? m.fit_with_idea({ title: idea()?.title ?? "" }) : m.fit_without_idea()}:
        </strong>{" "}
        {countsText(idea()?.counts ?? props.data.fit.counts)}
      </p>
      <Show when={ideas().length}>
        <label class={labelClass}>
          {m.fit_idea_choose()}
          <select
            class={controlClass}
            value={idea()?.id ?? ""}
            onChange={(event) => {
              // Ratings typed for the other idea stay readable.
              props.work.inputs.remember();
              setChosen(event.currentTarget.value);
            }}
          >
            <For each={ideas()} keyed={(entry) => entry.id}>
              {(entry) => <option value={entry().id}>{entry().title}</option>}
            </For>
          </select>
        </label>
      </Show>
      <ConditionList
        work={props.work}
        path={path()}
        conditions={props.data.fit.conditions}
        ideaId={idea()?.id ?? null}
        subjects={{ club: props.data.fit.profileVersion, idea: idea()?.subjectVersion ?? 0 }}
      />
      <h3 class="font-semibold wrap-anywhere">{m.condition_new()}</h3>
      <ConditionForm work={props.work} path={path()} />
      <IdeaLinks work={props.work} data={props.data} />
    </Section>
  );
};

import { Link } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { m } from "../paraglide/messages.js";
import { ConditionForm, ConditionList } from "./conditions.tsx";
import type { ProgramData } from "./load.ts";
import { countsText } from "./summary.tsx";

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
      <h3 id="ideen-verknuepft" tabindex={-1}>
        {m.ideas_linked()}
      </h3>
      <Show when={linked().length} fallback={<p>{m.ideas_none_linked()}</p>}>
        <ul class="entries">
          <For each={linked()} keyed={(idea) => idea.id}>
            {(idea) => (
              <li>
                <Link to="/ideen/$id" params={{ id: idea().id }}>
                  {idea().title}
                </Link>
                <span class="hint">{countsText(idea().counts)}</span>
                <button
                  type="button"
                  aria-disabled={busyState(action)}
                  onClick={() => void change(idea().id, "DELETE")}
                >
                  {m.idea_unlink({ title: idea().title })}
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={free().length}>
        <form
          aria-label={m.idea_link()}
          onSubmit={(event) => {
            event.preventDefault();
            if (picked()) void change(picked(), "PUT");
          }}
        >
          <label>
            {m.idea_link_choose()}
            <select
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
          <button type="submit" aria-disabled={busyState(action)}>
            {m.idea_link()}
          </button>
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
        <label>
          {m.fit_idea_choose()}
          <select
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
      <h3>{m.condition_new()}</h3>
      <ConditionForm work={props.work} path={path()} />
      <IdeaLinks work={props.work} data={props.data} />
    </Section>
  );
};

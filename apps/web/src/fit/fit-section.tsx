import { Link } from "@tanstack/solid-router";
import {
  actionsClass,
  Button,
  controlClass,
  formClass,
  hintClass,
  labelClass,
  linkTargetClass,
} from "@zuwendung/ui";
import { createSignal, For, Show } from "solid-js";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { CancelButton } from "../frame/give-up.tsx";
import { m } from "../paraglide/messages.js";
import { ConditionForm, ConditionList } from "./conditions.tsx";
import { countsText } from "./counts.ts";
import { type Close, NewEntry, noticeOf } from "./editing.tsx";
import type { ProgramData } from "./load.ts";

type Props = { work: Work; data: ProgramData };

const ideaPath = (props: Props, ideaId: string) =>
  `/treffer/${encodeURIComponent(props.data.row.id)}/ideen/${encodeURIComponent(ideaId)}`;
const linkErrors = { locked: m.idea_link_locked };

const LinkForm = (props: Props & { free: ProgramData["ideas"]; close: Close }) => {
  const action = createWorkAction(props.work);
  const [picked, setPicked] = createSignal("");
  const link = async (event: SubmitEvent) => {
    event.preventDefault();
    if (!picked()) return;
    if (await action.send(ideaPath(props, picked()), "PUT", {}, { errors: linkErrors }))
      props.close(noticeOf(action));
  };
  return (
    <form class={formClass} aria-label={m.idea_link()} onSubmit={link}>
      <label class={labelClass}>
        {m.idea_link_choose()}
        <select
          class={controlClass}
          required
          value={picked()}
          onChange={(event) => setPicked(event.currentTarget.value)}
        >
          <option value="">{m.choose()}</option>
          <For each={props.free} keyed={(idea) => idea.id}>
            {(idea) => <option value={idea().id}>{idea().title}</option>}
          </For>
        </select>
      </label>
      <div class={actionsClass}>
        <Button type="submit" aria-disabled={busyState(action)}>
          {m.idea_link()}
        </Button>
        <CancelButton busy={action.busy()} inputs={[]} onCancel={() => props.close()} />
      </div>
      <Messages action={action} />
    </form>
  );
};

const IdeaLinks = (props: Props) => {
  const action = createWorkAction(props.work);
  const linked = () => props.data.fit.ideas;
  const free = () =>
    props.data.ideas.filter(
      (idea) => idea.archivedAt === null && !linked().some((entry) => entry.id === idea.id),
    );
  const unlink = async ({ id, title }: { id: string; title: string }) => {
    if (!(await ask(m.fit_idea_unlink_confirm({ title }), m.unlink_action()))) return;
    if (await action.send(ideaPath(props, id), "DELETE", {}, { errors: linkErrors }))
      focus("ideen-verknuepft");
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
                <Link class={linkTargetClass} to="/ideen/$id" params={{ id: idea().id }}>
                  {idea().title}
                </Link>
                <span class={hintClass}>{countsText(idea().counts)}</span>
                <Button
                  variant="ghost"
                  aria-label={m.idea_unlink({ title: idea().title })}
                  aria-disabled={busyState(action)}
                  onClick={() => void unlink(idea())}
                >
                  {m.unlink_short()}
                </Button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Messages action={action} />
      <Show when={free().length}>
        <NewEntry id="idee-neu" label={m.idea_link()}>
          {(close) => <LinkForm {...props} free={free()} close={close} />}
        </NewEntry>
      </Show>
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
      <NewEntry id="bedingung-neu" label={m.condition_new()}>
        {(close) => <ConditionForm work={props.work} path={path()} close={close} />}
      </NewEntry>
      <IdeaLinks work={props.work} data={props.data} />
    </Section>
  );
};

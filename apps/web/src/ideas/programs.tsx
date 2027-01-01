import { Link } from "@tanstack/solid-router";
import {
  actionsClass,
  Button,
  formClass,
  hintClass,
  List,
  linkTargetClass,
  SaveButton,
  SelectField,
  StateMessage,
} from "@zuwendung/ui";
import { Link2 } from "lucide";
import { createSignal, For, Show } from "solid-js";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { countsText } from "../fit/counts.ts";
import { focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { OpenForm } from "../frame/opened.tsx";
import { statusLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import type { IdeaData } from "./load.ts";

export const IdeaPrograms = (props: { work: Work; data: IdeaData }) => {
  const action = createWorkAction(props.work);
  const [picked, setPicked] = createSignal("");
  const path = (trefferId: string) =>
    `/treffer/${encodeURIComponent(trefferId)}/ideen/${encodeURIComponent(props.data.idea.id)}`;
  const counts = (trefferId: string) =>
    props.data.leads
      .find((lead) => lead.id === trefferId)
      ?.fit?.ideas.find((entry) => entry.id === props.data.idea.id)?.counts;
  const free = () =>
    props.data.leads.filter((lead) => !props.data.programs.some((entry) => entry.id === lead.id));
  const change = async (trefferId: string, method: string, close?: () => void) => {
    const errors = { locked: m.idea_link_locked };
    if (await action.send(path(trefferId), method, {}, { errors })) {
      setPicked("");
      close?.();
      if (!close || !free().length) focus("idee-programme");
    }
  };
  return (
    <Section id="idee-programme" title={m.idea_program_title()}>
      <Show
        when={props.data.programs.length}
        fallback={
          <StateMessage
            icon={Link2}
            title={m.idea_program_none()}
            text={
              free().length && props.data.idea.archivedAt === null ? m.program_link() : undefined
            }
          />
        }
      >
        <List>
          <For each={props.data.programs} keyed={(program) => program.id}>
            {(program) => (
              <li class="flex min-w-0 flex-wrap items-center justify-between gap-3 px-4 py-3 wrap-anywhere">
                <div>
                  <Link class={linkTargetClass} to="/treffer/$id" params={{ id: program().id }}>
                    {program().name}
                  </Link>
                  <p class={hintClass}>
                    {program().giver ?? m.unknown()} · {statusLabel[program().status]()}
                  </p>
                  <Show when={counts(program().id)}>
                    {(numbers) => <p class={hintClass}>{countsText(numbers())}</p>}
                  </Show>
                </div>
                <Button
                  aria-disabled={busyState(action)}
                  onClick={async () => {
                    if (
                      action.busy() ||
                      !(await ask(
                        m.idea_unlink_confirm({ title: program().name }),
                        m.unlink_action(),
                      ))
                    )
                      return;
                    await change(program().id, "DELETE");
                  }}
                >
                  {m.idea_unlink({ title: program().name })}
                </Button>
              </li>
            )}
          </For>
        </List>
      </Show>
      <Show when={props.data.idea.archivedAt === null && free().length}>
        <OpenForm id="idea-link" label={m.program_link()} variant="outline">
          {(close) => (
            <form
              class={formClass}
              aria-label={m.program_link()}
              onSubmit={(event) => {
                event.preventDefault();
                if (picked()) void change(picked(), "PUT", close);
              }}
            >
              <SelectField
                label={m.program_link_choose()}
                required
                value={picked()}
                onChange={(event) => setPicked(event.currentTarget.value)}
              >
                <option value="">{m.choose()}</option>
                <For each={free()} keyed={(lead) => lead.id}>
                  {(lead) => <option value={lead().id}>{lead().name}</option>}
                </For>
              </SelectField>
              <div class={actionsClass}>
                <SaveButton
                  variant="outline"
                  label={m.program_link()}
                  busyLabel={m.saving()}
                  busy={action.busy()}
                />
                <Button
                  aria-disabled={action.busy() ? "true" : "false"}
                  onClick={() => {
                    if (action.busy()) return;
                    setPicked("");
                    close();
                  }}
                >
                  {m.cancel()}
                </Button>
              </div>
            </form>
          )}
        </OpenForm>
      </Show>
      <Messages action={action} />
      <Show when={props.data.akten.length}>
        <h3 class="font-semibold wrap-anywhere">{m.cases()}</h3>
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
    </Section>
  );
};

import { Link } from "@tanstack/solid-router";
import { Button, controlClass, formClass, hintClass, labelClass, linkClass } from "@zuwendung/ui";
import { createSignal, For, Show } from "solid-js";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { countsText } from "../fit/counts.ts";
import { focus } from "../forms.tsx";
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
  const change = async (trefferId: string, method: string) => {
    const errors = { locked: m.idea_link_locked };
    if (await action.send(path(trefferId), method, {}, { errors })) {
      setPicked("");
      focus("idee-programme");
    }
  };
  return (
    <Section id="idee-programme" title={m.idea_program_title()}>
      <Show when={props.data.programs.length} fallback={<p>{m.idea_program_none()}</p>}>
        <ul class="divide-y divide-border rounded-lg border border-border *:flex *:flex-wrap *:items-center *:justify-between *:gap-3 *:px-4 *:py-3 *:wrap-anywhere">
          <For each={props.data.programs} keyed={(program) => program.id}>
            {(program) => (
              <li>
                <div>
                  <Link class={linkClass} to="/treffer/$id" params={{ id: program().id }}>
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
                  onClick={() => void change(program().id, "DELETE")}
                >
                  {m.idea_unlink({ title: program().name })}
                </Button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={props.data.idea.archivedAt === null && free().length}>
        <form
          class={formClass}
          aria-label={m.program_link()}
          onSubmit={(event) => {
            event.preventDefault();
            if (picked()) void change(picked(), "PUT");
          }}
        >
          <label class={labelClass}>
            {m.program_link_choose()}
            <select
              class={controlClass}
              required
              value={picked()}
              onChange={(event) => setPicked(event.currentTarget.value)}
            >
              <option value="">{m.choose()}</option>
              <For each={free()} keyed={(lead) => lead.id}>
                {(lead) => <option value={lead().id}>{lead().name}</option>}
              </For>
            </select>
          </label>
          <Button type="submit" aria-disabled={busyState(action)}>
            {m.program_link()}
          </Button>
        </form>
      </Show>
      <Messages action={action} />
      <Show when={props.data.akten.length}>
        <h3 class="font-semibold wrap-anywhere">{m.cases()}</h3>
        <ul class="divide-y divide-border rounded-lg border border-border *:flex *:flex-wrap *:items-center *:justify-between *:gap-3 *:px-4 *:py-3 *:wrap-anywhere">
          <For each={props.data.akten} keyed={(akte) => akte.id}>
            {(akte) => (
              <li>
                <Link class={linkClass} to="/akten/$id" params={{ id: akte().id }}>
                  {akte().name}
                </Link>
                <span class={hintClass}>{statusLabel[akte().status]()}</span>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </Section>
  );
};

import { Link, useRouter } from "@tanstack/solid-router";
import {
  Button,
  checkboxClass,
  checkClass,
  controlClass,
  formClass,
  labelClass,
  linkClass,
  typedTextClass,
} from "@zuwendung/ui";
import { createSignal, For, flush, Show } from "solid-js";
import { deadlineStates } from "../../../../packages/foerderung/src/fields.ts";
import { FormState } from "../antrag/form-state.tsx";
import { Section } from "../antrag/parts.tsx";
import { api } from "../api.ts";
import type { Work } from "../deadlines/work.ts";
import { ErrorMessage, focus } from "../forms.tsx";
import { deadlineLabel, statusLabel, writeError } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { Area, Input, Select } from "./fields.tsx";
import type { ProgramData } from "./load.ts";
import { createTracked } from "./tracked.ts";
import type { CaseSummary, Condition } from "./types.ts";
import { kindLabels } from "./words.ts";

type Props = { work: Work; data: ProgramData };
type Excluding = Pick<Condition, "id" | "kind" | "text" | "source">;
type Refusal = { akten?: CaseSummary[]; conditions?: Excluding[] };

const CaseList = (props: { data: ProgramData }) => {
  const idea = (id: string | null) => props.data.ideas.find((entry) => entry.id === id);
  return (
    <Show when={props.data.akten.length} fallback={<p>{m.cases_none()}</p>}>
      <ul class="grid grid-cols-1">
        <For each={props.data.akten} keyed={(entry) => entry.id}>
          {(entry) => (
            <li class="grid grid-cols-1 gap-3 border-border border-t py-4 wrap-anywhere">
              <h3 class={typedTextClass}>
                <Link class={linkClass} to="/akten/$id" params={{ id: entry().id }}>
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
                    <Link class={linkClass} to="/ideen/$id" params={{ id: found().id }}>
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

/** A passed yearly date or window is not carried over, the next one is not known yet. */
const suggestedDeadline = ({ row, today }: ProgramData) => {
  const rule = row.deadlineRule;
  const passed =
    (rule === "jaehrlich" || rule === "fenster") && row.deadline !== null && row.deadline < today;
  return passed || rule === "pausiert"
    ? { state: "unklar", date: "" }
    : { state: row.deadlineState, date: row.deadline ?? "" };
};

const stateLabels = { bekannt: m.known, laufend: m.ongoing, unklar: m.unknown };

const createFollow = (props: Props) => {
  const router = useRouter();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [running, setRunning] = createSignal<CaseSummary[]>([]);
  const [confirmed, setConfirmed] = createSignal(false);
  const [excluding, setExcluding] = createSignal<Excluding[]>([]);
  const ideas = () =>
    props.data.fit.ideas.filter((entry) =>
      props.data.ideas.some((idea) => idea.id === entry.id && idea.archivedAt === null),
    );
  const ideaTitle = (id: string) =>
    ideas().find((entry) => entry.id === id)?.title ?? m.case_without_idea();
  const form = createTracked(props.work, m.follow_title(), {
    ideaId: { label: m.follow_idea(), stored: () => "", show: ideaTitle },
    deadlineState: {
      label: m.deadline(),
      stored: () => suggestedDeadline(props.data).state,
      show: (value) => stateLabels[value as keyof typeof stateLabels](),
    },
    deadline: { label: m.deadline_date(), stored: () => suggestedDeadline(props.data).date },
    reason: { label: m.follow_reason(), stored: () => "" },
  });
  const refuse = async (result: { error: string; status: number; details?: Refusal }) => {
    const { akten, conditions } = result.details ?? {};
    if (result.error === "running_case" && akten) {
      setRunning(akten);
      return focus("laufende-akten");
    }
    if (result.error === "exclusion" && conditions) {
      setExcluding(conditions);
      return focus("ausschlussgruende");
    }
    // Someone else changed the programme, so show what is stored now.
    if (result.status === 409 || result.status === 404)
      if (!(await props.work.reload())) return void setError(m.outdated_block());
    setError(result.error === "stale_version" ? m.work_stale() : writeError(result.error));
  };
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy()) return;
    if (props.work.outdated()) return void setError(m.outdated_block());
    setBusy(true);
    setError("");
    const sent = form.values();
    const known = sent.deadlineState === "bekannt";
    const result = await api<{ akteId: string }, Refusal>(
      `/treffer/${encodeURIComponent(props.data.row.id)}/akten`,
      "POST",
      {
        version: props.data.row.version,
        ideaId: sent.ideaId || null,
        deadlineState: sent.deadlineState,
        deadline: known ? sent.deadline : null,
        ...(excluding().length && { reason: sent.reason }),
        ...(confirmed() && { confirmRunning: true }),
      },
    );
    if (result.ok) {
      form.discard();
      // The leave guard must see that nothing is unsaved any more.
      flush();
      await router.navigate({ to: "/akten/$id", params: { id: result.data.akteId } });
    } else await refuse(result);
    setBusy(false);
  };
  const chooseIdea = (id: string) => {
    form.fields.ideaId.set(id);
    // The reasons against depend on the idea, the server names them again.
    setExcluding([]);
  };
  return {
    busy,
    error,
    running,
    confirmed,
    setConfirmed,
    excluding,
    ideas,
    form,
    submit,
    chooseIdea,
  };
};
type Follow = ReturnType<typeof createFollow>;

const Running = (props: { follow: Follow }) => (
  <Show when={props.follow.running().length}>
    <div class="grid grid-cols-1 gap-3 border-border border-t py-4 wrap-anywhere">
      <h4 class="font-semibold wrap-anywhere" id="laufende-akten" tabindex={-1}>
        {m.follow_running()}
      </h4>
      <ul>
        <For each={props.follow.running()} keyed={(entry) => entry.id}>
          {(entry) => (
            <li class={typedTextClass}>
              <Link class={linkClass} to="/akten/$id" params={{ id: entry().id }} target="_blank">
                {entry().name}
              </Link>{" "}
              · {statusLabel[entry().status]()}
            </li>
          )}
        </For>
      </ul>
      <label class={checkClass}>
        <input
          class={checkboxClass}
          type="checkbox"
          required
          checked={props.follow.confirmed()}
          onChange={(event) => props.follow.setConfirmed(event.currentTarget.checked)}
        />
        {m.follow_confirm_running()}
      </label>
    </div>
  </Show>
);

const Exclusions = (props: { follow: Follow }) => (
  <Show when={props.follow.excluding().length}>
    <div class="grid grid-cols-1 gap-3 border-border border-t py-4 wrap-anywhere">
      <h4 class="font-semibold wrap-anywhere" id="ausschlussgruende" tabindex={-1}>
        {m.follow_excluded()}
      </h4>
      <ul>
        <For each={props.follow.excluding()} keyed={(entry) => entry.id}>
          {(entry) => (
            <li class={typedTextClass}>
              {kindLabels[entry().kind]()}: {entry().text} ({m.condition_source()}: {entry().source}
              )
            </li>
          )}
        </For>
      </ul>
      <Area
        label={m.follow_reason()}
        hint={m.follow_reason_hint()}
        field={props.follow.form.fields.reason}
        required
        maxlength={1000}
        rows={2}
      />
    </div>
  </Show>
);

const FollowForm = (props: Props) => {
  const follow = createFollow(props);
  const f = follow.form.fields;
  return (
    <form class={formClass} onSubmit={follow.submit} aria-label={m.follow_title()}>
      <h3 class="font-semibold wrap-anywhere">{m.follow_title()}</h3>
      <label class={labelClass}>
        {m.follow_idea()}
        <select
          class={controlClass}
          value={f.ideaId.value()}
          onChange={(e) => follow.chooseIdea(e.currentTarget.value)}
        >
          <option value="">{m.case_without_idea()}</option>
          <For each={follow.ideas()} keyed={(entry) => entry.id}>
            {(entry) => <option value={entry().id}>{entry().title}</option>}
          </For>
        </select>
      </label>
      <Select
        label={m.deadline()}
        field={f.deadlineState}
        options={deadlineStates.map((value) => [value, stateLabels[value]()] as const)}
      />
      <Show when={f.deadlineState.value() === "bekannt"}>
        <Input label={m.deadline_date()} field={f.deadline} type="date" required />
      </Show>
      <Running follow={follow} />
      <Exclusions follow={follow} />
      <FormState focusId="akten" entries={follow.form.states()} />
      <Button type="submit" aria-disabled={follow.busy() ? "true" : "false"}>
        {m.follow()}
      </Button>
      <ErrorMessage text={follow.error()} />
    </form>
  );
};

export const CasesSection = (props: Props) => (
  <Section id="akten" title={m.cases_section()}>
    <CaseList data={props.data} />
    <Show when={props.data.row.status === "neu" || props.data.row.status === "verfolgt"}>
      <FollowForm work={props.work} data={props.data} />
    </Show>
  </Section>
);

import {
  actionsClass,
  Button,
  controlClass,
  formClass,
  hintClass,
  labelClass,
  typedTextClass,
} from "@zuwendung/ui";
import { For, Show, untrack } from "solid-js";
import { m } from "../paraglide/messages.js";
import { type App, createChange } from "./action.ts";
import { createField, sameTrimmed } from "./field.ts";
import { FormState } from "./form-state.tsx";
import { busyState, Messages, Section } from "./parts.tsx";
import type { Draft } from "./types.ts";

type Question = Draft["questions"][number];

const statusLabel = {
  offen: m.question_open,
  beantwortet: m.question_answered,
  nicht_noetig: m.question_waived,
};

const QuestionEntry = (props: { app: App; question: Question }) => {
  const action = createChange(props.app);
  const answer = props.app.inputs.track(
    untrack(() => `${props.question.question}: ${m.question_answer()}`),
    createField(() => props.question.answer, sameTrimmed),
  );
  const headingId = () => `question-${props.question.id}`;
  const resolve = async (event: SubmitEvent) => {
    event.preventDefault();
    const status = event.submitter?.getAttribute("value");
    const sent = answer.value();
    const path = `/fragen/${encodeURIComponent(props.question.id)}`;
    const body = { status, answer: sent };
    const form = { conflict: answer.conflict, settle: () => answer.settle(sent) };
    if (await action.change(path, "PUT", body, form)) props.app.focus(headingId());
  };
  return (
    <li class="grid grid-cols-1 gap-3 border-border border-t py-4 wrap-anywhere">
      <h3 id={headingId()} tabindex={-1} class={typedTextClass}>
        {props.question.question}
      </h3>
      <p class={hintClass}>{statusLabel[props.question.status]()}</p>
      <form class={formClass} onSubmit={resolve} aria-labelledby={headingId()}>
        <label class={labelClass}>
          {m.question_answer()}
          <textarea
            class={controlClass}
            rows={2}
            required
            maxlength={1000}
            value={answer.value()}
            onInput={(event) => answer.set(event.currentTarget.value)}
          />
        </label>
        <FormState
          focusId={headingId()}
          entries={[
            { label: m.question_answer(), field: answer, stored: () => props.question.answer },
          ]}
        />
        <div class={actionsClass}>
          <Button type="submit" value="beantwortet" aria-disabled={busyState(action)}>
            {m.question_answer_save()}
          </Button>
          <Button type="submit" value="nicht_noetig" aria-disabled={busyState(action)}>
            {m.question_waive()}
          </Button>
        </div>
        <Messages action={action} />
      </form>
    </li>
  );
};

export const QuestionsSection = (props: { app: App; draft: Pick<Draft, "questions"> }) => {
  const action = createChange(props.app);
  const question = props.app.inputs.track(
    m.question_new(),
    createField(() => "", sameTrimmed),
  );
  const ask = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = question.value();
    await action.change(
      "/fragen",
      "POST",
      { question: sent },
      { settle: () => question.settle(sent) },
    );
  };
  return (
    <Section id="fragen" title={m.questions_title()}>
      <Show when={props.draft.questions.length} fallback={<p>{m.questions_empty()}</p>}>
        <ul class="grid grid-cols-1">
          <For each={props.draft.questions} keyed={(entry) => entry.id}>
            {(entry) => <QuestionEntry app={props.app} question={entry()} />}
          </For>
        </ul>
      </Show>
      <form class={formClass} onSubmit={ask}>
        <label class={labelClass}>
          {m.question_new()}
          <textarea
            class={controlClass}
            rows={2}
            required
            maxlength={1000}
            value={question.value()}
            onInput={(event) => question.set(event.currentTarget.value)}
          />
        </label>
        <FormState
          focusId="fragen"
          entries={[{ label: m.question_new(), field: question, stored: () => "" }]}
        />
        <Button type="submit" aria-disabled={busyState(action)}>
          {m.question_add()}
        </Button>
        <Messages action={action} />
      </form>
    </Section>
  );
};

import { For, Show, untrack } from "solid-js";
import { focus } from "../forms.tsx";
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
    if (await action.change(path, "PUT", body, form)) focus(headingId());
  };
  return (
    <li class="entry">
      <h3 id={headingId()} tabindex={-1} class="record-text">
        {props.question.question}
      </h3>
      <p class="hint">{statusLabel[props.question.status]()}</p>
      <form onSubmit={resolve} aria-labelledby={headingId()}>
        <label>
          {m.question_answer()}
          <textarea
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
        <div class="record-actions">
          <button type="submit" value="beantwortet" aria-disabled={busyState(action)}>
            {m.question_answer_save()}
          </button>
          <button type="submit" value="nicht_noetig" aria-disabled={busyState(action)}>
            {m.question_waive()}
          </button>
        </div>
        <Messages action={action} />
      </form>
    </li>
  );
};

export const QuestionsSection = (props: { app: App; draft: Draft }) => {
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
        <ul class="entry-list">
          <For each={props.draft.questions} keyed={(entry) => entry.id}>
            {(entry) => <QuestionEntry app={props.app} question={entry()} />}
          </For>
        </ul>
      </Show>
      <form onSubmit={ask}>
        <label>
          {m.question_new()}
          <textarea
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
        <button type="submit" aria-disabled={busyState(action)}>
          {m.question_add()}
        </button>
        <Messages action={action} />
      </form>
    </Section>
  );
};

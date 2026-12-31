import { createSignal, For, Show, untrack } from "solid-js";
import { characterCount } from "../../../../packages/foerderung/src/application.ts";
import { m } from "../paraglide/messages.js";
import { type App, createChange } from "./action.ts";
import { createField, createForm, sameTrimmed } from "./field.ts";
import { FormState } from "./form-state.tsx";
import { busyState, Messages, Section } from "./parts.tsx";
import type { ApplicationText, Draft } from "./types.ts";

const createTextForm = (app: App, text: () => ApplicationText | undefined) => {
  const stored = {
    heading: () => text()?.heading ?? "",
    instruction: () => text()?.instruction ?? "",
    limit: () => String(text()?.limit ?? ""),
    text: () => text()?.text ?? "",
  };
  const name = untrack(stored.heading) || m.text_new();
  const field = (label: string, read: () => string, same?: typeof sameTrimmed) =>
    app.inputs.track(`${name}: ${label}`, createField(read, same));
  const form = createForm({
    heading: field(m.text_heading(), stored.heading, sameTrimmed),
    instruction: field(m.text_instruction(), stored.instruction),
    limit: field(m.text_limit(), stored.limit),
    text: field(m.text_body(), stored.text),
  });
  return { ...form, stored };
};
type TextForm = ReturnType<typeof createTextForm>;
const body = (values: ReturnType<TextForm["values"]>) => ({
  ...values,
  limit: values.limit.trim() ? Number(values.limit) : null,
});

const TextFields = (props: { id: string; form: TextForm; locked?: boolean }) => {
  const fields = () => props.form.fields;
  const stored = () => props.form.stored;
  const count = () => characterCount(props.form.fields.text.value());
  const limit = () => Number(props.form.fields.limit.value()) || 0;
  return (
    <>
      <label>
        {m.text_heading()}
        <input
          type="text"
          required
          readonly={props.locked}
          maxlength={200}
          value={props.form.fields.heading.value()}
          onInput={(event) => props.form.fields.heading.set(event.currentTarget.value)}
        />
      </label>
      <label>
        {m.text_instruction()}
        <textarea
          rows={2}
          readonly={props.locked}
          maxlength={5000}
          value={props.form.fields.instruction.value()}
          onInput={(event) => props.form.fields.instruction.set(event.currentTarget.value)}
        />
      </label>
      <label>
        {m.text_limit()}
        <input
          type="number"
          readonly={props.locked}
          min="1"
          step="1"
          inputmode="numeric"
          value={props.form.fields.limit.value()}
          onInput={(event) => props.form.fields.limit.set(event.currentTarget.value)}
        />
      </label>
      <label>
        {m.text_body()}
        <textarea
          rows={6}
          readonly={props.locked}
          maxlength={40000}
          aria-describedby={`${props.id}-count`}
          aria-invalid={limit() && count() > limit() ? "true" : "false"}
          value={props.form.fields.text.value()}
          onInput={(event) => props.form.fields.text.set(event.currentTarget.value)}
        />
      </label>
      <p class={limit() && count() > limit() ? "error" : "hint"} id={`${props.id}-count`}>
        {limit()
          ? m.characters_of({ count: count(), limit: limit() })
          : m.characters({ count: count() })}
        <Show when={limit() && count() > limit()}> · {m.characters_over()}</Show>
      </p>
      <FormState
        focusId={props.id}
        entries={[
          { label: m.text_heading(), field: fields().heading, stored: stored().heading },
          {
            label: m.text_instruction(),
            field: fields().instruction,
            stored: stored().instruction,
          },
          { label: m.text_limit(), field: fields().limit, stored: stored().limit },
          { label: m.text_body(), field: fields().text, stored: stored().text },
        ]}
      />
    </>
  );
};

const TextEntry = (props: { app: App; text: ApplicationText; index: number; total: number }) => {
  const action = createChange(props.app);
  const form = createTextForm(props.app, () => props.text);
  const [removing, setRemoving] = createSignal(false);
  const headingId = () => `text-${props.text.id}`;
  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    const values = form.values();
    const sent = { ...body(values), textId: props.text.id };
    await action.change("/texte", "PUT", sent, {
      conflict: form.conflict,
      settle: () => form.settle(values),
    });
  };
  // Moving sends the stored text, so unsaved typing is not saved along the way.
  const move = async (direction: "up" | "down") => {
    const position = props.index + (direction === "up" ? -1 : 1);
    if (position < 0 || position >= props.total) return;
    const { id, heading, instruction, text, limit } = props.text;
    const moved = await action.change("/texte", "PUT", {
      textId: id,
      heading,
      instruction,
      text,
      limit,
      position,
    });
    if (moved) props.app.focus(`${headingId()}-${direction}`);
  };
  const remove = async () => {
    if (!window.confirm(m.text_remove_confirm({ name: props.text.heading }))) return;
    const path = `/texte/${encodeURIComponent(props.text.id)}`;
    // What was typed goes with the text, so nothing may be added until the answer is there.
    setRemoving(true);
    const removed = await action.change(path, "DELETE", {}, { settle: form.discard });
    setRemoving(false);
    if (removed) props.app.focus("texte");
  };
  return (
    <li class="entry">
      <h3 id={headingId()} tabindex={-1}>
        {props.text.heading}
      </h3>
      <form onSubmit={save} aria-labelledby={headingId()}>
        <TextFields id={headingId()} form={form} locked={removing()} />
        <div class="record-actions">
          <button type="submit" aria-disabled={busyState(action)}>
            {m.text_save()}
          </button>
          <button
            type="button"
            id={`${headingId()}-up`}
            aria-disabled={action.busy() || props.index === 0 ? "true" : "false"}
            onClick={() => void move("up")}
          >
            {m.text_up()}
          </button>
          <button
            type="button"
            id={`${headingId()}-down`}
            aria-disabled={action.busy() || props.index === props.total - 1 ? "true" : "false"}
            onClick={() => void move("down")}
          >
            {m.text_down()}
          </button>
          <button type="button" aria-disabled={busyState(action)} onClick={() => void remove()}>
            {m.text_remove()}
          </button>
        </div>
        <Messages action={action} />
      </form>
    </li>
  );
};

const NewText = (props: { app: App }) => {
  const action = createChange(props.app);
  const form = createTextForm(props.app, () => undefined);
  const add = async (event: SubmitEvent) => {
    event.preventDefault();
    const values = form.values();
    await action.change("/texte", "PUT", body(values), { settle: () => form.settle(values) });
  };
  return (
    <>
      <h3 id="text-new" tabindex={-1}>
        {m.text_new()}
      </h3>
      <form onSubmit={add} aria-labelledby="text-new">
        <TextFields id="text-new" form={form} />
        <button type="submit" aria-disabled={busyState(action)}>
          {m.text_add()}
        </button>
        <Messages action={action} />
      </form>
    </>
  );
};

export const TextsSection = (props: { app: App; draft: Pick<Draft, "texts"> }) => (
  <Section id="texte" title={props.app.words.texts()}>
    <Show when={props.draft.texts.length}>
      <ol class="entry-list">
        <For each={props.draft.texts} keyed={(text) => text.id}>
          {(text, index) => (
            <TextEntry
              app={props.app}
              text={text()}
              index={index()}
              total={props.draft.texts.length}
            />
          )}
        </For>
      </ol>
    </Show>
    <NewText app={props.app} />
  </Section>
);

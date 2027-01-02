import { actionsClass, Button, formClass, hintClass, typedTextClass } from "@zuwendung/ui";
import { Show } from "solid-js";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { type Close, Editable, noticeOf } from "../fit/editing.tsx";
import { Area } from "../fit/fields.tsx";
import { createTracked } from "../fit/tracked.ts";
import { giveUp } from "../frame/give-up.ts";
import type { Case } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { createWorkAction, type Work } from "./work.ts";

type Props = {
  work: Work;
  row: Case;
  /** Saving would outdate the version the open case form was started with. */
  locked: boolean;
};

/** The server stores a case as a whole, so everything else goes back as it is. */
const noteBody = (row: Case, notes: string) => ({
  name: row.name,
  giver: row.giver,
  kind: row.kind,
  sourceUrl: row.sourceUrl,
  checkedAt: row.checkedAt,
  deadlineState: row.deadlineState,
  deadline: row.deadline,
  amountState: row.amountState,
  amountFromCents: row.amountFromCents,
  amountToCents: row.amountToCents,
  rationale: row.rationale,
  version: row.version,
  notes,
});

const NoteForm = (props: Props & { close: Close }) => {
  const action = createWorkAction(props.work);
  const form = createTracked(props.work, m.notes(), {
    notes: { label: m.notes(), stored: () => props.row.notes },
  });
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (props.locked) return;
    const sent = form.values();
    const options = { conflict: form.conflict, settle: () => form.settle(sent) };
    const saved = await action.send("", "PUT", noteBody(props.row, sent.notes), options);
    if (saved && !form.dirty()) props.close(noticeOf(action));
  };
  return (
    <form class={formClass} onSubmit={submit} aria-label={m.note_edit()}>
      <Area label={m.notes()} field={form.fields.notes} maxlength={2500} rows={4} />
      <FormState focusId="record-notes" entries={form.states()} />
      <Show when={props.locked}>
        <p class={hintClass} id="note-locked">
          {m.step_locked()}
        </p>
      </Show>
      <div class={actionsClass}>
        <Button
          type="submit"
          aria-disabled={props.locked ? "true" : busyState(action)}
          aria-describedby={props.locked ? "note-locked" : undefined}
        >
          {m.note_save()}
        </Button>
        <Button
          onClick={async () => {
            if (!(await giveUp(form))) return;
            props.close();
          }}
        >
          {m.cancel()}
        </Button>
      </div>
      <Messages action={action} />
    </form>
  );
};

export const NoteSection = (props: Props) => (
  <Section id="record-notes" title={m.notes()}>
    <p class={typedTextClass}>{props.row.notes || m.no_notes()}</p>
    <Editable
      headingId="record-notes"
      forms={[
        {
          label: m.note_edit(),
          children: (close) => <NoteForm {...props} close={close} />,
        },
      ]}
    />
  </Section>
);

import { untrack } from "solid-js";
import { createField } from "../antrag/field.ts";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { m } from "../paraglide/messages.js";
import { PersonSelect, personLabel } from "./people.tsx";
import type { CaseData } from "./types.ts";
import { createWorkAction, type Work } from "./work.ts";

export const AssigneeSection = (props: { work: Work; data: CaseData }) => {
  const action = createWorkAction(props.work);
  const stored = () => props.data.assignee?.id ?? "";
  const person = props.work.inputs.track(
    m.assignee(),
    createField(stored, undefined, (id) =>
      personLabel(
        untrack(() => props.data.people),
        id,
      ),
    ),
  );
  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = person.value();
    const body = { version: props.data.row.version, assigneeId: sent || null };
    const form = { conflict: person.conflict, settle: () => person.settle(sent) };
    await action.send("/zustaendig", "PUT", body, form);
  };
  return (
    <Section id="zustaendig" title={m.assignee()}>
      <form onSubmit={save}>
        <PersonSelect
          label={m.assignee_case()}
          people={props.data.people}
          value={person.value()}
          choose={person.set}
        />
        <FormState
          focusId="zustaendig"
          entries={[
            {
              label: m.assignee(),
              field: person,
              stored: () => personLabel(props.data.people, stored()),
            },
          ]}
        />
        <button type="submit" aria-disabled={busyState(action)}>
          {m.assignee_save()}
        </button>
        <Messages action={action} />
      </form>
    </Section>
  );
};

import { actionsClass, Button, formClass, SaveButton, SelectField } from "@zuwendung/ui";
import { Combine } from "lucide";
import { createSignal, For, Show } from "solid-js";
import { Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { OpenForm } from "../frame/opened.tsx";
import { m } from "../paraglide/messages.js";
import type { GiverData } from "./load.ts";

export const Merge = (props: { work: Work; data: GiverData; dirty: () => boolean }) => {
  const action = createWorkAction(props.work);
  const [picked, setPicked] = createSignal("");
  const merge = async (event: SubmitEvent, close: () => void) => {
    event.preventDefault();
    const source = props.data.others.find((row) => row.id === picked());
    if (!source) return;
    if (props.dirty()) {
      action.setNotice("");
      return void action.setError(m.save_text_first());
    }
    const { giver } = props.data;
    if (
      !(await ask(
        m.giver_merge_confirm({ source: source.name, target: giver.name }),
        m.giver_merge(),
      ))
    )
      return;
    const done = await action.send(
      `/foerdergeber/${encodeURIComponent(giver.id)}/zusammenfuehren`,
      "POST",
      { version: giver.version, sourceId: source.id, sourceVersion: source.version },
      { errors: { merge_text_too_long: m.giver_merge_too_long } },
      m.giver_merged({ source: source.name }),
    );
    if (!done) return;
    setPicked("");
    close();
    if (!props.data.others.length) focus("geber-zusammenfuehren");
  };
  return (
    <Section id="geber-zusammenfuehren" title={m.giver_merge_title()}>
      <p>{m.giver_merge_hint()}</p>
      <Show when={props.data.others.length} fallback={<p>{m.giver_merge_none()}</p>}>
        <OpenForm id="merge-giver" label={m.giver_merge_title()} icon={Combine} variant="outline">
          {(close) => (
            <form
              class={formClass}
              onSubmit={(event) => void merge(event, close)}
              aria-label={m.giver_merge_title()}
            >
              <SelectField
                label={m.giver_merge_choose()}
                required
                value={picked()}
                onChange={(event) => setPicked(event.currentTarget.value)}
              >
                <option value="">{m.choose()}</option>
                <For each={props.data.others} keyed={(row) => row.id}>
                  {(row) => <option value={row().id}>{row().name}</option>}
                </For>
              </SelectField>
              <div class={actionsClass}>
                <SaveButton
                  variant="outline"
                  label={m.giver_merge()}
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
    </Section>
  );
};

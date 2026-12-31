import { createSignal, For, Show } from "solid-js";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { m } from "../paraglide/messages.js";
import type { GiverData } from "./load.ts";

export const Merge = (props: { work: Work; data: GiverData; dirty: () => boolean }) => {
  const action = createWorkAction(props.work);
  const [picked, setPicked] = createSignal("");
  const merge = async (event: SubmitEvent) => {
    event.preventDefault();
    const source = props.data.others.find((row) => row.id === picked());
    if (!source) return;
    if (props.dirty()) {
      action.setNotice("");
      return void action.setError(m.save_text_first());
    }
    const { giver } = props.data;
    if (!window.confirm(m.giver_merge_confirm({ source: source.name, target: giver.name }))) return;
    const done = await action.send(
      `/foerdergeber/${encodeURIComponent(giver.id)}/zusammenfuehren`,
      "POST",
      { version: giver.version, sourceId: source.id, sourceVersion: source.version },
      { errors: { merge_text_too_long: m.giver_merge_too_long } },
      m.giver_merged({ source: source.name }),
    );
    if (!done) return;
    setPicked("");
    focus("geber-zusammenfuehren");
  };
  return (
    <Section id="geber-zusammenfuehren" title={m.giver_merge_title()}>
      <p>{m.giver_merge_hint()}</p>
      <Show when={props.data.others.length} fallback={<p>{m.giver_merge_none()}</p>}>
        <form onSubmit={merge} aria-label={m.giver_merge_title()}>
          <label>
            {m.giver_merge_choose()}
            <select
              required
              value={picked()}
              onChange={(event) => setPicked(event.currentTarget.value)}
            >
              <option value="">{m.choose()}</option>
              <For each={props.data.others} keyed={(row) => row.id}>
                {(row) => <option value={row().id}>{row().name}</option>}
              </For>
            </select>
          </label>
          <button type="submit" class="danger" aria-disabled={busyState(action)}>
            {m.giver_merge()}
          </button>
        </form>
      </Show>
      <Messages action={action} />
    </Section>
  );
};

import { actionsClass, Button, controlClass, hintClass, labelClass } from "@zuwendung/ui";
import { For, Show } from "solid-js";
import { manualOnly, rhythms } from "../../../../packages/foerderung/src/search.ts";
import { FormState } from "../antrag/form-state.tsx";
import { busyState } from "../antrag/parts.tsx";
import type { Work, WorkAction } from "../deadlines/work.ts";
import { Input, Select } from "../fit/fields.tsx";
import { createTracked } from "../fit/tracked.ts";
import { m } from "../paraglide/messages.js";
import type { Source } from "./types.ts";
import { rhythmLabels, sourceErrors } from "./words.ts";

export type GiverOption = { id: string; name: string };
export const sourcesHeading = "search-sources";
export const sourceAddressInput = "search-source-address";
export const sourcesPath = "/suche/quellen";

export const SourceForm = (props: {
  work: Work;
  action: WorkAction;
  source: Source | undefined;
  giverId: string | undefined;
  givers: GiverOption[] | undefined;
  close: () => void;
}) => {
  const options = rhythms.map((rhythm) => [rhythm, rhythmLabels[rhythm]()] as const);
  const form = createTracked(props.work, m.source(), {
    url: { label: m.giver_source_url(), stored: () => props.source?.url ?? "" },
    rhythm: {
      label: m.search_rhythm(),
      stored: () => props.source?.rhythm ?? "monatlich",
      show: (value) => options.find(([key]) => key === value)?.[1] ?? m.unknown(),
    },
    checkedOn: { label: m.giver_checked_on(), stored: () => props.source?.checkedOn ?? "" },
    nextCheckOn: { label: m.giver_next_check(), stored: () => props.source?.nextCheckOn ?? "" },
    giver: {
      label: m.search_giver(),
      stored: () => props.giverId ?? props.source?.giverId ?? "",
      show: (value) => props.givers?.find((giver) => giver.id === value)?.name ?? m.unknown(),
    },
  });
  /** An automatic date must not turn into a reminder for a manual check. */
  const automatic = { cleared: false };
  const setRhythm = (rhythm: string) => {
    const stored = props.source;
    const next = form.fields.nextCheckOn;
    if (stored && stored.rhythm !== "aus") {
      if (rhythm === "aus" && next.value() === stored.nextCheckOn) {
        next.set("");
        automatic.cleared = true;
      } else if (rhythm !== "aus" && automatic.cleared) {
        if (next.value() === "") next.discard();
        automatic.cleared = false;
      }
    }
    form.fields.rhythm.set(rhythm);
  };
  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = form.values();
    const current = props.source;
    const body = {
      url: sent.url,
      giverId: sent.giver || null,
      rhythm: sent.rhythm,
      nextCheckOn: sent.nextCheckOn || null,
    };
    const done = await props.action.send(
      current ? `${sourcesPath}/${encodeURIComponent(current.id)}` : sourcesPath,
      current ? "PUT" : "POST",
      current ? { ...body, version: current.version, checkedOn: sent.checkedOn || null } : body,
      {
        errors: sourceErrors,
        conflict: form.conflict,
        settle: () => form.settle(sent),
        creating: !current,
      },
    );
    // A new address makes it another source, so the one edited here is gone.
    if (done && (props.source?.id !== current?.id || !form.dirty())) props.close();
  };
  return (
    <form
      class="grid grid-cols-1 gap-3 border-border border-t py-4 wrap-anywhere"
      aria-label={props.source ? m.search_edit_source() : m.giver_add_source()}
      onSubmit={save}
    >
      <Input
        field={form.fields.url}
        label={m.giver_source_url()}
        id={sourceAddressInput}
        type="url"
        required
        maxlength={2048}
      />
      <Show when={props.givers}>
        {(givers) => (
          <label class={labelClass}>
            {m.search_giver()}
            <select
              class={controlClass}
              value={form.fields.giver.value()}
              onChange={(event) => form.fields.giver.set(event.currentTarget.value)}
            >
              <option value="">{m.search_no_giver()}</option>
              <For each={givers()} keyed={(giver) => giver.id}>
                {(giver) => <option value={giver().id}>{giver().name}</option>}
              </For>
            </select>
          </label>
        )}
      </Show>
      <Select
        field={{ ...form.fields.rhythm, set: setRhythm }}
        label={m.search_rhythm()}
        options={options}
      />
      <Show when={manualOnly(form.fields.url.value())}>
        <p class={hintClass}>{m.search_manual_source()}</p>
      </Show>
      <Show when={props.source}>
        <label class={labelClass}>
          {m.giver_checked_on()}
          <input
            class={controlClass}
            type="date"
            value={form.fields.checkedOn.value()}
            onInput={(event) => form.fields.checkedOn.set(event.currentTarget.value)}
          />
        </label>
      </Show>
      <Input
        field={form.fields.nextCheckOn}
        label={m.giver_next_check()}
        type="date"
        hint={m.search_next_hint()}
      />
      <FormState focusId={sourceAddressInput} entries={form.states()} />
      <div class={actionsClass}>
        <Button type="submit" variant="primary" aria-disabled={busyState(props.action)}>
          {m.search_save_source()}
        </Button>
        <Button
          aria-disabled={busyState(props.action)}
          onClick={() => {
            if (props.action.busy()) return;
            form.discard();
            props.close();
          }}
        >
          {m.cancel()}
        </Button>
      </div>
    </form>
  );
};

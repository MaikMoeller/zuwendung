import {
  actionsClass,
  Button,
  formClass,
  hintClass,
  SaveButton,
  SelectField,
  TextField,
} from "@zuwendung/ui";
import { createSignal, createUniqueId, For, Show, untrack } from "solid-js";
import { manualOnly, rhythms } from "../../../../packages/foerderung/src/search.ts";
import { FormState } from "../antrag/form-state.tsx";
import { busyState } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { Input, Select } from "../fit/fields.tsx";
import { createTracked } from "../fit/tracked.ts";
import { ErrorMessage, holdFocus } from "../forms.tsx";
import { giveUp } from "../frame/give-up.ts";
import { m } from "../paraglide/messages.js";
import type { Source } from "./types.ts";
import { rhythmLabels, sourceErrors } from "./words.ts";

export type GiverOption = { id: string; name: string };
export const sourcesHeading = "search-sources";
export const sourcesPath = "/suche/quellen";

type SourceProps = {
  work: Work;
  source: Source | undefined;
  giverId: string | undefined;
  givers: GiverOption[] | undefined;
  /** The message outlives the form, so the list shows it. */
  saved: (notice: string) => void;
  close: () => void;
};

const sourceForm = (props: SourceProps, options: readonly (readonly [string, string])[]) =>
  createTracked(props.work, m.source(), {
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

const createRhythm = (props: SourceProps, form: ReturnType<typeof sourceForm>) => {
  /** An automatic date must not turn into a reminder for a manual check. */
  const automatic = { cleared: false };
  return (rhythm: string) => {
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
};

export const SourceForm = (props: SourceProps) => {
  const options = rhythms.map((rhythm) => [rhythm, rhythmLabels[rhythm]()] as const);
  const addressId = createUniqueId();
  // Each form has its own message, so it stands where someone types.
  const action = createWorkAction(props.work);
  /** The address another source already has */
  const [taken, setTaken] = createSignal<string>();
  const form = sourceForm(props, options);
  const setRhythm = createRhythm(props, form);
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
    const move = holdFocus();
    const answer = { duplicate: false };
    setTaken(undefined);
    const done = await action.send(
      current ? `${sourcesPath}/${encodeURIComponent(current.id)}` : sourcesPath,
      current ? "PUT" : "POST",
      current ? { ...body, version: current.version, checkedOn: sent.checkedOn || null } : body,
      {
        errors: {
          ...sourceErrors,
          // Said at the field instead
          duplicate: () => {
            answer.duplicate = true;
            setTaken(sent.url);
            return "";
          },
        },
        conflict: form.conflict,
        settle: () => form.settle(sent),
        creating: !current,
      },
    );
    if (answer.duplicate) move(addressId);
    if (done) props.saved(untrack(action.notice));
    // A new address makes it another source, so the one edited here is gone.
    if (done && (props.source?.id !== current?.id || !form.dirty())) props.close();
  };
  return (
    <form
      class={formClass}
      aria-label={props.source ? m.search_edit_source() : m.giver_add_source()}
      onSubmit={save}
    >
      <Input
        field={form.fields.url}
        label={m.giver_source_url()}
        id={addressId}
        error={taken() === form.fields.url.value() ? m.search_source_duplicate() : undefined}
        type="url"
        required
        maxlength={2048}
      />
      <Show when={props.givers}>
        {(givers) => (
          <SelectField
            label={m.search_giver()}
            value={form.fields.giver.value()}
            onChange={(event) => form.fields.giver.set(event.currentTarget.value)}
          >
            <option value="">{m.search_no_giver()}</option>
            <For each={givers()} keyed={(giver) => giver.id}>
              {(giver) => <option value={giver().id}>{giver().name}</option>}
            </For>
          </SelectField>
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
        <TextField
          label={m.giver_checked_on()}
          type="date"
          value={form.fields.checkedOn.value()}
          onInput={(event) => form.fields.checkedOn.set(event.currentTarget.value)}
        />
      </Show>
      <Input
        field={form.fields.nextCheckOn}
        label={m.giver_next_check()}
        type="date"
        hint={m.search_next_hint()}
      />
      <FormState focusId={addressId} entries={form.states()} />
      <ErrorMessage text={action.error()} />
      <div class={actionsClass}>
        <SaveButton
          variant={props.source || props.giverId ? "outline" : "primary"}
          label={m.search_save_source()}
          busyLabel={m.saving()}
          busy={action.busy()}
        />
        <Button
          aria-disabled={busyState(action)}
          onClick={async () => {
            if (action.busy()) return;
            if (!(await giveUp(form))) return;
            props.close();
          }}
        >
          {m.cancel()}
        </Button>
      </div>
    </form>
  );
};

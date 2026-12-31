import { Link } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { nextCheck } from "../../../../packages/foerderung/src/search.ts";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { ExternalLink } from "../fit/fields.tsx";
import { focus } from "../forms.tsx";
import { dateLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import {
  type GiverOption,
  SourceForm,
  sourceAddressInput,
  sourcesHeading,
  sourcesPath,
} from "./source-form.tsx";
import type { Source } from "./types.ts";
import { resultLabels, rhythmLabels, sourceErrors } from "./words.ts";

const day = (value: string | null) => (value ? dateLabel(value) : m.unknown());

/** The server fills in the date from the rhythm, so nothing planned here is unknown. */
const nextDay = ({ rhythm, checkedOn, nextCheckOn, due, programs }: Source) => {
  if (due) return m.search_next_run();
  // The search leaves out a source that only rejected programmes use.
  const left = programs.length > 0 && programs.every(({ status }) => status === "abgelehnt");
  if (left && rhythm !== "aus") return m.search_next_none();
  const next = nextCheckOn ?? (checkedOn && nextCheck(checkedOn, rhythm));
  if (next) return dateLabel(next);
  return rhythm === "aus" ? m.search_next_none() : m.search_next_run();
};

const SourceFacts = (props: { source: Source; showGiver: boolean }) => (
  <>
    <p>
      <ExternalLink url={props.source.url} />
    </p>
    <Show when={props.showGiver}>
      <p>
        <Show when={props.source.giverId} fallback={m.search_no_giver()}>
          {(id) => (
            <Link to="/foerdergeber/$id" params={{ id: id() }}>
              {props.source.giverName || m.unknown()}
            </Link>
          )}
        </Show>
      </p>
    </Show>
    <dl class="facts">
      <div>
        <dt>{m.search_rhythm()}</dt>
        <dd>{rhythmLabels[props.source.rhythm]()}</dd>
      </div>
      <div>
        <dt>{m.search_result()}</dt>
        <dd>{props.source.lastResult ? resultLabels[props.source.lastResult]() : m.unknown()}</dd>
      </div>
      <div>
        <dt>{m.giver_checked_on()}</dt>
        <dd>{day(props.source.checkedOn)}</dd>
      </div>
      <div>
        <dt>{m.giver_next_check()}</dt>
        <dd>{nextDay(props.source)}</dd>
      </div>
    </dl>
    <Show when={props.source.due}>
      <p>{m.search_source_due()}</p>
    </Show>
    <Show when={props.source.manualDue}>
      <p>{m.search_source_manual_due()}</p>
    </Show>
  </>
);

export const Sources = (props: {
  work: Work;
  sources: Source[];
  giverId?: string;
  givers?: GiverOption[];
}) => {
  const action = createWorkAction(props.work);
  const [editor, setEditor] = createSignal<{ id: string | null }>();
  const current = () => props.sources.find(({ id }) => id === editor()?.id);
  const formOpen = () => editor() && (editor()?.id === null || current());
  const open = (id: string | null) => {
    if (action.busy()) return;
    action.setError("");
    action.setNotice("");
    setEditor({ id });
    focus(sourceAddressInput);
  };
  const close = () => {
    setEditor(undefined);
    focus(sourcesHeading);
  };
  const remove = async (source: Source) => {
    if (action.busy()) return;
    if (!window.confirm(m.entry_remove_confirm({ name: source.url }))) return;
    if (
      await action.send(
        `${sourcesPath}/${encodeURIComponent(source.id)}`,
        "DELETE",
        { version: source.version },
        { errors: sourceErrors },
        m.entry_removed(),
      )
    )
      close();
  };
  return (
    <Section id={sourcesHeading} title={m.giver_sources()}>
      <Show
        when={formOpen()}
        fallback={
          <button type="button" aria-disabled={busyState(action)} onClick={() => open(null)}>
            {m.giver_add_source()}
          </button>
        }
      >
        <SourceForm
          work={props.work}
          source={current()}
          action={action}
          giverId={props.giverId}
          givers={props.givers}
          close={close}
        />
      </Show>
      <Messages action={action} />
      <Show when={props.sources.length} fallback={<p>{m.search_no_sources()}</p>}>
        <ul class="entry-list">
          <For each={props.sources} keyed={(source) => source.id}>
            {(source) => (
              <li class="entry">
                <SourceFacts source={source()} showGiver={Boolean(props.givers)} />
                <div class="record-actions">
                  <button
                    type="button"
                    aria-disabled={busyState(action)}
                    disabled={Boolean(formOpen())}
                    onClick={() => open(source().id)}
                  >
                    {m.entry_edit_name({ name: source().url })}
                  </button>
                  <button
                    type="button"
                    aria-disabled={busyState(action)}
                    disabled={Boolean(formOpen())}
                    onClick={() => void remove(source())}
                  >
                    {m.entry_remove({ name: source().url })}
                  </button>
                </div>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </Section>
  );
};

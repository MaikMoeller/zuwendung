import { Link } from "@tanstack/solid-router";
import { Button, factsClass, List, linkTargetClass, StateMessage } from "@zuwendung/ui";
import { Link2, Pencil } from "lucide";
import { createSignal, For, Show } from "solid-js";
import { nextCheck } from "../../../../packages/foerderung/src/search.ts";
import { busyState, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { ExternalLink } from "../fit/fields.tsx";
import { ErrorMessage, holdFocus, rescueFocus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { OpenForm } from "../frame/opened.tsx";
import { dateLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { type GiverOption, SourceForm, sourcesHeading, sourcesPath } from "./source-form.tsx";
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
    <p class="[&_a]:inline-flex [&_a]:min-h-tap [&_a]:min-w-tap [&_a]:items-center">
      <ExternalLink url={props.source.url} />
    </p>
    <Show when={props.showGiver}>
      <p>
        <Show when={props.source.giverId} fallback={m.search_no_giver()}>
          {(id) => (
            <Link class={linkTargetClass} to="/foerdergeber/$id" params={{ id: id() }}>
              {props.source.giverName || m.unknown()}
            </Link>
          )}
        </Show>
      </p>
    </Show>
    <dl class={factsClass}>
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

type ListProps = { work: Work; sources: Source[]; giverId?: string; givers?: GiverOption[] };
const errorId = `${sourcesHeading}-error`;

const createList = (props: ListProps) => {
  const action = createWorkAction(props.work);
  /** The source whose deletion was tried last. The error stands there while the source does. */
  const [tried, setTried] = createSignal("");
  const clear = () => {
    action.setError("");
    action.setNotice("");
  };
  const remove = async (source: Source) => {
    if (action.busy()) return;
    if (!(await ask(m.entry_remove_confirm({ name: source.url }), m.delete_action()))) return;
    const move = holdFocus();
    setTried(source.id);
    const removed = await action.send(
      `${sourcesPath}/${encodeURIComponent(source.id)}`,
      "DELETE",
      { version: source.version },
      { errors: sourceErrors },
      m.entry_removed(),
    );
    if (removed) move(sourcesHeading);
    else rescueFocus(errorId, sourcesHeading);
  };
  const errorAt = (id: string) => (tried() === id ? action.error() : "");
  const lostError = () => (props.sources.some(({ id }) => id === tried()) ? "" : action.error());
  return { action, clear, remove, errorAt, lostError };
};

const SourceEntry = (props: {
  list: ReturnType<typeof createList>;
  source: Source;
  work: Work;
  giverId: string | undefined;
  givers: GiverOption[] | undefined;
}) => (
  <li class="grid grid-cols-1 gap-3 px-4 py-3 wrap-anywhere">
    <SourceFacts source={props.source} showGiver={Boolean(props.givers)} />
    <ErrorMessage text={props.list.errorAt(props.source.id)} />
    <div class="flex flex-wrap items-start gap-2">
      <OpenForm
        id={`edit-source-${props.source.id}`}
        label={m.entry_edit_short()}
        name={m.entry_edit_short_name({ name: props.source.url })}
        icon={Pencil}
        onOpen={props.list.clear}
      >
        {(close) => (
          <SourceForm
            work={props.work}
            source={props.source}
            giverId={props.giverId}
            givers={props.givers}
            saved={props.list.action.setNotice}
            close={() => {
              close();
              // With a new address this entry is gone.
              rescueFocus(sourcesHeading);
            }}
          />
        )}
      </OpenForm>
      <Button
        aria-disabled={busyState(props.list.action)}
        aria-label={m.entry_remove_short_name({ name: props.source.url })}
        onClick={() => void props.list.remove(props.source)}
      >
        {m.delete_action()}
      </Button>
    </div>
  </li>
);

export const Sources = (props: ListProps) => {
  const list = createList(props);
  return (
    <Section id={sourcesHeading} title={m.giver_sources()}>
      <OpenForm
        id="add-search-source"
        label={m.giver_add_source()}
        variant={props.giverId ? "outline" : "primary"}
        onOpen={list.clear}
      >
        {(close) => (
          <SourceForm
            work={props.work}
            source={undefined}
            giverId={props.giverId}
            givers={props.givers}
            saved={list.action.setNotice}
            close={close}
          />
        )}
      </OpenForm>
      <ErrorMessage text={list.lostError()} id={errorId} />
      <p role="status">{list.action.notice()}</p>
      <Show
        when={props.sources.length}
        fallback={
          <StateMessage icon={Link2} title={m.search_no_sources()} text={m.search_sources_hint()} />
        }
      >
        <List>
          <For each={props.sources} keyed={(source) => source.id}>
            {(source) => (
              <SourceEntry
                list={list}
                source={source()}
                work={props.work}
                giverId={props.giverId}
                givers={props.givers}
              />
            )}
          </For>
        </List>
      </Show>
    </Section>
  );
};

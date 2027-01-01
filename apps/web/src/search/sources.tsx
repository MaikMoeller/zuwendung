import { Link } from "@tanstack/solid-router";
import { Button, factsClass, List, linkTargetClass, StateMessage } from "@zuwendung/ui";
import { Link2, Pencil } from "lucide";
import { For, Show } from "solid-js";
import { nextCheck } from "../../../../packages/foerderung/src/search.ts";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { ExternalLink } from "../fit/fields.tsx";
import { focus } from "../forms.tsx";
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
    <p class="[&_a]:inline-flex [&_a]:min-h-11 [&_a]:min-w-11 [&_a]:items-center">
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

export const Sources = (props: {
  work: Work;
  sources: Source[];
  giverId?: string;
  givers?: GiverOption[];
}) => {
  const action = createWorkAction(props.work);
  const remove = async (source: Source) => {
    if (action.busy()) return;
    if (!(await ask(m.entry_remove_confirm({ name: source.url }), m.delete_action()))) return;
    if (
      await action.send(
        `${sourcesPath}/${encodeURIComponent(source.id)}`,
        "DELETE",
        { version: source.version },
        { errors: sourceErrors },
        m.entry_removed(),
      )
    )
      focus(sourcesHeading);
  };
  return (
    <Section id={sourcesHeading} title={m.giver_sources()}>
      <OpenForm
        id="add-search-source"
        label={m.giver_add_source()}
        variant={props.giverId ? "outline" : "primary"}
      >
        {(close) => (
          <SourceForm
            work={props.work}
            source={undefined}
            action={action}
            giverId={props.giverId}
            givers={props.givers}
            close={close}
          />
        )}
      </OpenForm>
      <Messages action={action} />
      <Show
        when={props.sources.length}
        fallback={
          <StateMessage icon={Link2} title={m.search_no_sources()} text={m.search_sources_hint()} />
        }
      >
        <List>
          <For each={props.sources} keyed={(source) => source.id}>
            {(source) => (
              <li class="grid grid-cols-1 gap-3 px-4 py-4 wrap-anywhere">
                <SourceFacts source={source()} showGiver={Boolean(props.givers)} />
                <div class="flex flex-wrap items-start gap-2">
                  <Button
                    aria-disabled={busyState(action)}
                    aria-label={m.entry_remove_short_name({ name: source().url })}
                    onClick={() => void remove(source())}
                  >
                    {m.delete_action()}
                  </Button>
                  <OpenForm
                    id={`edit-source-${source().id}`}
                    label={m.entry_edit_short()}
                    name={m.entry_edit_short_name({ name: source().url })}
                    icon={Pencil}
                  >
                    {(close) => (
                      <SourceForm
                        work={props.work}
                        source={source()}
                        action={action}
                        giverId={props.giverId}
                        givers={props.givers}
                        close={() => {
                          close();
                          if (!props.sources.some(({ id }) => id === source().id))
                            focus(sourcesHeading);
                        }}
                      />
                    )}
                  </OpenForm>
                </div>
              </li>
            )}
          </For>
        </List>
      </Show>
    </Section>
  );
};

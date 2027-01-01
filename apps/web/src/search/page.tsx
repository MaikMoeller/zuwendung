import { Button, List, PageHead, StateMessage, typedTextClass } from "@zuwendung/ui";
import { Search } from "lucide";
import { For, Show } from "solid-js";
import { LeftInputs, OutdatedNotice } from "../antrag/form-state.tsx";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { ExternalLink } from "../fit/fields.tsx";
import { get } from "../fit/load.ts";
import { createPage } from "../fit/page.ts";
import { timestampLabel } from "../funding.ts";
import { listGivers } from "../givers/load.ts";
import { m } from "../paraglide/messages.js";
import { Changes } from "./changes.tsx";
import { Sources } from "./sources.tsx";
import type { Run, SearchData } from "./types.ts";
import { pauseErrors } from "./words.ts";

export const loadSearch = async () => {
  const [record, givers] = await Promise.all([get<SearchData>("/suche"), listGivers()]);
  return { ...record, givers };
};
type Data = Awaited<ReturnType<typeof loadSearch>>;

const RunStatus = (props: { data: Data; work: Work }) => {
  const action = createWorkAction(props.work);
  const toggle = () => {
    const { version, paused } = props.data;
    void action.send("/suche/pause", "PUT", { version, paused: !paused }, { errors: pauseErrors });
  };
  return (
    <Section id="search-status" title={m.search_last_run()}>
      <p>{props.data.lastRun ? timestampLabel(props.data.lastRun.finishedAt) : m.unknown()}</p>
      <Show when={props.data.overdue}>
        <p>
          <strong>{m.search_run_overdue()}</strong>
        </p>
      </Show>
      <Show when={props.data.paused}>
        <p>{m.search_paused()}</p>
      </Show>
      <Button aria-disabled={busyState(action)} onClick={toggle}>
        {props.data.paused ? m.search_resume() : m.search_pause()}
      </Button>
      <Messages action={action} />
    </Section>
  );
};

const RunDetails = (props: { run: Run }) => {
  const ideas = () => props.run.parts.filter((key) => key.startsWith("idee:")).length;
  return (
    <>
      <strong>
        {m.by_at({ name: props.run.accessName, date: timestampLabel(props.run.finishedAt) })}
      </strong>
      <p>{m.search_run_counts(props.run.numbers)}</p>
      <Show when={props.run.parts.length}>
        <ul>
          <Show when={props.run.parts.includes("export_bund")}>
            <li>{m.search_export_federal()}</li>
          </Show>
          <Show when={props.run.parts.includes("export_land")}>
            <li>{m.search_export_states()}</li>
          </Show>
          <Show when={props.run.parts.includes("export_eu")}>
            <li>{m.search_export_eu()}</li>
          </Show>
          <Show when={ideas()}>
            <li>{m.search_run_ideas({ count: ideas() })}</li>
          </Show>
        </ul>
      </Show>
      <Show when={props.run.remark}>
        <p class={typedTextClass}>{props.run.remark}</p>
      </Show>
    </>
  );
};

export const SearchPage = (props: { loaded: Data }) => {
  const { work, data } = createPage(() => props.loaded, loadSearch);
  return (
    <>
      <PageHead title={m.search_title()} id="search-heading" />
      <OutdatedNotice app={work} focusId="search-heading" />
      <LeftInputs app={work} focusId="search-heading" />
      <RunStatus data={data()} work={work} />
      <Changes changes={data().changes} />
      <Sources work={work} sources={data().sources} givers={data().givers} />
      <Section id="search-runs" title={m.search_recent_runs()}>
        <Show
          when={data().runs.length}
          fallback={
            <StateMessage icon={Search} title={m.search_no_runs()} text={m.search_run_next()} />
          }
        >
          <List>
            <For each={data().runs} keyed={(run) => run.id}>
              {(run) => (
                <li class="grid gap-2 px-4 py-3 text-sm wrap-anywhere">
                  <RunDetails run={run()} />
                </li>
              )}
            </For>
          </List>
        </Show>
      </Section>
      <Section id="search-attribution" title={m.search_attribution()}>
        <p>{m.search_credit()}</p>
        <p class="[&_a]:inline-flex [&_a]:min-h-tap [&_a]:min-w-tap [&_a]:items-center">
          <ExternalLink url="https://www.foerderdatenbank.de/" />
        </p>
      </Section>
    </>
  );
};

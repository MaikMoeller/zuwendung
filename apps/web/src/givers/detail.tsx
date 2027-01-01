import { PageHead } from "@zuwendung/ui";
import { Show, untrack } from "solid-js";
import { LeftInputs, OutdatedNotice } from "../antrag/form-state.tsx";
import { createPage } from "../fit/page.ts";
import { HistoryEntries } from "../history.tsx";
import { m } from "../paraglide/messages.js";
import { Sources } from "../search/sources.tsx";
import { GiverForm } from "./form.tsx";
import { type GiverData, loadGiver } from "./load.ts";
import { Merge } from "./merge.tsx";
import { GiverRecords } from "./records.tsx";

export const GiverPage = (props: { loaded: GiverData }) => {
  const id = untrack(() => props.loaded.giver.id);
  const { work, data } = createPage(
    () => props.loaded,
    () => loadGiver(id),
  );
  const unsaved = { dirty: () => false };
  return (
    <>
      <PageHead title={data().giver.name} id="giver-heading" />
      <div class="grid grid-cols-1 gap-3 *:last:mb-6">
        <Show when={data().overdue}>
          <p>
            <strong>{m.giver_overdue()}</strong>
          </p>
        </Show>
        <OutdatedNotice app={work} focusId="giver-heading" />
        <LeftInputs app={work} focusId="giver-heading" />
      </div>
      <GiverForm
        work={work}
        data={data()}
        onForm={(form) => {
          unsaved.dirty = form.dirty;
        }}
      />
      <Sources work={work} giverId={id} sources={data().giver.sources} />
      <GiverRecords data={data()} />
      <Merge work={work} data={data()} dirty={() => unsaved.dirty() || work.inputs.unsaved()} />
      <HistoryEntries entries={data().history} />
    </>
  );
};

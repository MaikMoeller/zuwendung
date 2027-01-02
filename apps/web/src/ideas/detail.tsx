import { actionsClass, Button, PageHead } from "@zuwendung/ui";
import { Show, untrack } from "solid-js";
import { LeftInputs, OutdatedNotice } from "../antrag/form-state.tsx";
import { busyState, Messages } from "../antrag/parts.tsx";
import { createWorkAction } from "../deadlines/work.ts";
import { createPage } from "../fit/page.ts";
import { holdFocus } from "../forms.tsx";
import { HistoryEntries } from "../history.tsx";
import { m } from "../paraglide/messages.js";
import { IdeaForm } from "./form.tsx";
import { type IdeaData, loadIdea } from "./load.ts";
import { IdeaPrograms } from "./programs.tsx";

export const IdeaPage = (props: { loaded: IdeaData }) => {
  const id = untrack(() => props.loaded.idea.id);
  const { work, data } = createPage(
    () => props.loaded,
    () => loadIdea(id),
  );
  const action = createWorkAction(work);
  const archived = () => data().idea.archivedAt !== null;
  const archive = async () => {
    const body = { version: data().idea.version, archived: !archived() };
    const giveFocus = holdFocus();
    if (await action.send(`/ideen/${encodeURIComponent(id)}/archivieren`, "POST", body))
      giveFocus("idea-heading");
  };
  return (
    <>
      <PageHead title={data().idea.title} id="idea-heading" />
      <div class="mb-6 grid grid-cols-1 gap-3 [&>p:empty]:-mt-3">
        <Show when={archived()}>
          <p>
            <strong>{m.idea_archived()}</strong> {m.idea_archived_hint()}
          </p>
        </Show>
        <div class={actionsClass}>
          <Button aria-disabled={busyState(action)} onClick={() => void archive()}>
            {archived() ? m.idea_reopen() : m.idea_archive()}
          </Button>
        </div>
        <Messages action={action} />
        <OutdatedNotice app={work} focusId="idea-heading" />
        <LeftInputs app={work} focusId="idea-heading" />
      </div>
      <IdeaForm work={work} idea={data().idea} />
      <IdeaPrograms work={work} data={data()} />
      <HistoryEntries entries={data().history} />
    </>
  );
};

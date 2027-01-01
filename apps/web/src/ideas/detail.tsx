import { actionsClass, Button } from "@zuwendung/ui";
import { Show, untrack } from "solid-js";
import { LeftInputs, OutdatedNotice } from "../antrag/form-state.tsx";
import { busyState, Messages } from "../antrag/parts.tsx";
import { createWorkAction } from "../deadlines/work.ts";
import { createPage } from "../fit/page.ts";
import { focus } from "../forms.tsx";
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
    if (await action.send(`/ideen/${encodeURIComponent(id)}/archivieren`, "POST", body))
      focus("idea-heading");
  };
  return (
    <>
      <h1
        class="text-balance font-semibold font-title text-[1.75rem]/[2.125rem] wrap-anywhere md:text-2xl"
        id="idea-heading"
        tabindex={-1}
      >
        {data().idea.title}
      </h1>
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
      <IdeaForm work={work} idea={data().idea} />
      <IdeaPrograms work={work} data={data()} />
      <HistoryEntries entries={data().history} />
    </>
  );
};

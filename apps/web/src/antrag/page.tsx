import { Link, useBlocker } from "@tanstack/solid-router";
import { createSignal, flush, Show, untrack } from "solid-js";
import { focus } from "../forms.tsx";
import { m } from "../paraglide/messages.js";
import type { App } from "./action.ts";
import { ApprovalSection } from "./approval.tsx";
import { Contents } from "./contents.tsx";
import { CostSection } from "./costs.tsx";
import { DispatchSection } from "./dispatch.tsx";
import { createInputs } from "./field.ts";
import { FilesSection } from "./files.tsx";
import { LeftInputs, OutdatedNotice } from "./form-state.tsx";
import { loadApplication } from "./load.ts";
import { OpenPoints } from "./open-points.tsx";
import { PacketSection } from "./packet.tsx";
import { Section } from "./parts.tsx";
import { QuestionsSection } from "./questions.tsx";
import { createState } from "./state.ts";
import { TextsSection } from "./texts.tsx";
import type { ApplicationData, Preview } from "./types.ts";
import { CoverSection, WaySection } from "./way.tsx";

const Editor = (props: {
  app: App;
  data: ApplicationData;
  preview: Preview;
  lost: boolean;
  approved: () => void;
}) => (
  <>
    <WaySection app={props.app} draft={props.data.draft} />
    <Show when={props.data.draft.way?.kind === "email"}>
      <CoverSection app={props.app} draft={props.data.draft} />
    </Show>
    <TextsSection app={props.app} draft={props.data.draft} />
    <CostSection app={props.app} draft={props.data.draft} />
    <QuestionsSection app={props.app} draft={props.data.draft} />
    <FilesSection app={props.app} draft={props.data.draft} library={props.data.library} />
    <OpenPoints draft={props.data.draft} preview={props.preview} />
    <ApprovalSection
      app={props.app}
      draft={props.data.draft}
      preview={props.preview}
      packet={props.data.packet}
      lost={props.lost}
      approved={props.approved}
    />
  </>
);

const createApp = (props: { akteId: string; data: ApplicationData }) => {
  const inputs = createInputs();
  const { data, outdated, reload } = createState(
    () => props.data,
    () => loadApplication(untrack(() => props.akteId)),
    () => inputs.remember(),
  );
  const [lost, setLost] = createSignal(false);
  const [changes, setChanges] = createSignal(0);
  const app: App = {
    get akteId() {
      return props.akteId;
    },
    get base() {
      return `/akten/${encodeURIComponent(props.akteId)}/antrag`;
    },
    version: () => data().draft.version,
    revoked: () => setLost(true),
    inputs,
    reload: async (settle) => {
      const before = untrack(inputs.left).length;
      const loaded = await reload(settle);
      flush();
      // The focused field may be among those that are gone.
      if (untrack(inputs.left).length > before && document.activeElement === document.body)
        focus("eingaben");
      return loaded;
    },
    focus: (id) => {
      if (document.activeElement?.id !== "eingaben") focus(id);
    },
    outdated,
    changing: () => changes() > 0,
    setChanging: (step) => setChanges((current) => current + step),
  };
  useBlocker({
    shouldBlockFn: ({ current, next }) =>
      current.pathname !== next.pathname &&
      untrack(inputs.unsaved) &&
      !window.confirm(m.leave_confirm()),
    enableBeforeUnload: () => untrack(inputs.unsaved),
  });
  return { app, data, lost, approved: () => setLost(false) };
};

export const ApplicationPage = (props: { akteId: string; data: ApplicationData }) => {
  const { app, data, lost, approved } = createApp(props);
  const draft = () => data().draft;
  const byEmail = () =>
    draft().submission?.status === "sent"
      ? draft().submission?.way === "email"
      : draft().way?.kind === "email";
  const packet = () => {
    const current = data().packet;
    return current && current.way?.kind !== "email" ? current : null;
  };
  return (
    <>
      <h1 id="antrag" tabindex={-1}>
        {m.application_title({ name: data().name })}
      </h1>
      <p>
        <Link class="action-link" to="/akten/$id" params={{ id: props.akteId }}>
          {m.back_to_case()}
        </Link>
      </p>
      <OutdatedNotice app={app} focusId="antrag" />
      <LeftInputs app={app} focusId="antrag" />
      <Show
        when={data().preview}
        fallback={
          <>
            <p>{draft().status === "entwurf" ? m.locked_delivery() : m.locked_status()}</p>
            <Show when={byEmail() ? data().packet : null}>
              {(sent) => (
                <Section id="fassung" title={m.approved_version()}>
                  <Contents
                    view={sent()}
                    pdfHref={`/api${app.base}/paket/pdf?checksum=${sent().checksum}`}
                    fileHref={(id) =>
                      `/api${app.base}/paket/dateien/${encodeURIComponent(id)}?checksum=${sent().checksum}`
                    }
                  />
                </Section>
              )}
            </Show>
          </>
        }
      >
        {(preview) => (
          <Editor app={app} data={data()} preview={preview()} lost={lost()} approved={approved} />
        )}
      </Show>
      <Show when={byEmail()}>
        <DispatchSection app={app} draft={draft()} packet={data().packet} />
      </Show>
      <Show when={packet()}>
        {(current) => <PacketSection app={app} draft={draft()} packet={current()} />}
      </Show>
    </>
  );
};

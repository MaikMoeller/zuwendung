import { Link } from "@tanstack/solid-router";
import { createSignal, Show } from "solid-js";
import { m } from "../paraglide/messages.js";
import type { App } from "./action.ts";
import { ApprovalSection } from "./approval.tsx";
import { Contents } from "./contents.tsx";
import { CostSection } from "./costs.tsx";
import { DispatchSection } from "./dispatch.tsx";
import { createInputs } from "./field.ts";
import { FilesSection } from "./files.tsx";
import { OpenPoints } from "./open-points.tsx";
import { PacketSection } from "./packet.tsx";
import { Section } from "./parts.tsx";
import { QuestionsSection } from "./questions.tsx";
import { TextsSection } from "./texts.tsx";
import type { Draft, FileInfo, Packet, Preview } from "./types.ts";
import { CoverSection, WaySection } from "./way.tsx";

export type ApplicationData = {
  name: string;
  draft: Draft;
  preview: Preview | null;
  packet: Packet | null;
  library: FileInfo[];
};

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

export const ApplicationPage = (props: { akteId: string; data: ApplicationData }) => {
  const [lost, setLost] = createSignal(false);
  const [changes, setChanges] = createSignal(0);
  const app: App = {
    get akteId() {
      return props.akteId;
    },
    get base() {
      return `/akten/${encodeURIComponent(props.akteId)}/antrag`;
    },
    version: () => props.data.draft.version,
    revoked: () => setLost(true),
    inputs: createInputs(),
    changing: () => changes() > 0,
    setChanging: (step) => setChanges((current) => current + step),
  };
  const draft = () => props.data.draft;
  const byEmail = () =>
    draft().submission?.status === "sent"
      ? draft().submission?.way === "email"
      : draft().way?.kind === "email";
  const packet = () =>
    props.data.packet && props.data.packet.way?.kind !== "email" ? props.data.packet : null;
  return (
    <>
      <h1>{m.application_title({ name: props.data.name })}</h1>
      <p>
        <Link class="action-link" to="/akten/$id" params={{ id: props.akteId }}>
          {m.back_to_case()}
        </Link>
      </p>
      <Show
        when={props.data.preview}
        fallback={
          <>
            <p>{draft().status === "entwurf" ? m.locked_delivery() : m.locked_status()}</p>
            <Show when={byEmail() ? props.data.packet : null}>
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
          <Editor
            app={app}
            data={props.data}
            preview={preview()}
            lost={lost()}
            approved={() => setLost(false)}
          />
        )}
      </Show>
      <Show when={byEmail()}>
        <DispatchSection app={app} draft={draft()} packet={props.data.packet} />
      </Show>
      <Show when={packet()}>
        {(current) => <PacketSection app={app} draft={draft()} packet={current()} />}
      </Show>
    </>
  );
};

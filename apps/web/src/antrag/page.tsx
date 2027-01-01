import { Link } from "@tanstack/solid-router";
import { buttonClass } from "@zuwendung/ui";
import { Show, untrack } from "solid-js";
import { m } from "../paraglide/messages.js";
import type { App } from "./action.ts";
import { createApp } from "./app.ts";
import { ApprovalSection } from "./approval.tsx";
import { Contents } from "./contents.tsx";
import { CostSection } from "./costs.tsx";
import { DispatchSection } from "./dispatch.tsx";
import { FilesSection } from "./files.tsx";
import { LeftInputs, OutdatedNotice } from "./form-state.tsx";
import { loadApplication } from "./load.ts";
import { OpenPoints } from "./open-points.tsx";
import { PacketSection } from "./packet.tsx";
import { Section } from "./parts.tsx";
import { QuestionsSection } from "./questions.tsx";
import { TextsSection } from "./texts.tsx";
import type { ApplicationData, Preview } from "./types.ts";
import { CoverSection, WaySection } from "./way.tsx";
import { applicationWords } from "./words.ts";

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
      approval={props.data.draft.approval}
      Contents={Contents}
      preview={props.preview}
      packet={props.data.packet}
      lost={props.lost}
      approved={props.approved}
    />
  </>
);

const createPage = (props: { akteId: string; data: ApplicationData }) =>
  createApp({
    akteId: () => props.akteId,
    base: () => `/akten/${encodeURIComponent(props.akteId)}/antrag`,
    words: applicationWords,
    initial: () => props.data,
    load: () => loadApplication(untrack(() => props.akteId)),
    version: (data) => data.draft.version,
  });

export const ApplicationPage = (props: { akteId: string; data: ApplicationData }) => {
  const { app, data, lost, approved } = createPage(props);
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
      <h1
        class="text-balance font-semibold font-title text-[1.75rem]/[2.125rem] wrap-anywhere md:text-2xl"
        id="antrag"
        tabindex={-1}
      >
        {m.application_title({ name: data().name })}
      </h1>
      <p>
        <Link
          class={buttonClass({ variant: "ghost" })}
          to="/akten/$id"
          params={{ id: props.akteId }}
        >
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
        <DispatchSection
          app={app}
          draft={draft()}
          open={draft().status === "entwurf"}
          packet={data().packet}
        />
      </Show>
      <Show when={packet()}>
        {(current) => (
          <PacketSection
            app={app}
            submission={draft().submission}
            open={draft().status === "entwurf"}
            packet={current()}
            Contents={Contents}
          />
        )}
      </Show>
    </>
  );
};

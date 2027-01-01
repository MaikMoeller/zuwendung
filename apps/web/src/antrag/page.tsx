import { Show, untrack } from "solid-js";
import { dateLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import type { App } from "./action.ts";
import { createApp } from "./app.ts";
import { ApprovalSection } from "./approval.tsx";
import { Contents } from "./contents.tsx";
import { CostSection } from "./costs.tsx";
import { describeHints, describePoint } from "./describe.ts";
import { DispatchSection } from "./dispatch.tsx";
import { FilesSection } from "./files.tsx";
import { loadApplication } from "./load.ts";
import { PacketSection } from "./packet.tsx";
import { countOpen } from "./part-state.ts";
import { Section } from "./parts.tsx";
import { Points } from "./points.tsx";
import { QuestionsSection } from "./questions.tsx";
import { openState, type Part, releasePart, Sections } from "./sections.tsx";
import { TextsSection } from "./texts.tsx";
import type { ApplicationData } from "./types.ts";
import { CoverSection, WaySection } from "./way.tsx";
import { applicationWords } from "./words.ts";

const editParts = (
  app: App,
  data: () => ApplicationData,
  open: (key: string) => number,
): Part[] => {
  const draft = () => data().draft;
  const part = (key: string, label: string, content: Part["content"]): Part => ({
    key,
    label,
    state: openState(open(key)),
    content,
  });
  return [
    part("weg", m.part_way(), () => (
      <>
        <WaySection app={app} draft={draft()} />
        <Show when={draft().way?.kind === "email"}>
          <CoverSection app={app} draft={draft()} />
        </Show>
      </>
    )),
    part("texte", m.texts_title(), () => <TextsSection app={app} draft={draft()} />),
    part("kosten", m.cost_title(), () => <CostSection app={app} draft={draft()} />),
    part("fragen", m.questions_title(), () => <QuestionsSection app={app} draft={draft()} />),
    part("anlagen", m.files_title(), () => (
      <FilesSection app={app} draft={draft()} library={data().library} />
    )),
  ];
};

/** Why nothing can be edited, and what was sent. */
const Locked = (props: { app: App; data: ApplicationData; byEmail: boolean }) => (
  <>
    <p class="mb-6">
      {props.data.draft.status === "entwurf" ? m.locked_delivery() : m.locked_status()}
    </p>
    <Show when={props.byEmail ? props.data.packet : null}>
      {(sent) => (
        <Section id="fassung" title={m.approved_version()}>
          <Contents
            view={sent()}
            pdfHref={`/api${props.app.base}/paket/pdf?checksum=${sent().checksum}`}
            fileHref={(id) =>
              `/api${props.app.base}/paket/dateien/${encodeURIComponent(id)}?checksum=${sent().checksum}`
            }
          />
        </Section>
      )}
    </Show>
  </>
);

/** Stays in place from the approval to the result of the delivery, so no message gets lost. */
const Release = (props: {
  app: App;
  data: ApplicationData;
  lost: boolean;
  approved: () => void;
}) => {
  const draft = () => props.data.draft;
  const open = () => draft().status === "entwurf";
  const byEmail = () =>
    draft().submission?.status === "sent"
      ? draft().submission?.way === "email"
      : draft().way?.kind === "email";
  const packet = () => {
    const current = props.data.packet;
    return current && current.way?.kind !== "email" ? current : null;
  };
  return (
    <>
      <Show
        when={props.data.preview}
        fallback={<Locked app={props.app} data={props.data} byEmail={byEmail()} />}
      >
        {(preview) => (
          <ApprovalSection
            app={props.app}
            approval={draft().approval}
            Contents={Contents}
            preview={preview()}
            packet={props.data.packet}
            lost={props.lost}
            approved={props.approved}
          />
        )}
      </Show>
      <Show when={byEmail()}>
        <DispatchSection app={props.app} draft={draft()} open={open()} packet={props.data.packet} />
      </Show>
      <Show when={packet()}>
        {(current) => (
          <PacketSection
            app={props.app}
            submission={draft().submission}
            open={open()}
            packet={current()}
            Contents={Contents}
          />
        )}
      </Show>
    </>
  );
};

const noteOf = ({ name, preview, packet }: ApplicationData) => {
  const view = preview ?? packet;
  const deadline = view?.deadline ? `${m.deadline()} ${dateLabel(view.deadline)}` : null;
  return [name, view?.giver, deadline].filter(Boolean).join(" · ");
};

export const ApplicationPage = (props: { akteId: string; data: ApplicationData }) => {
  const { app, data, lost, approved } = createApp({
    akteId: () => props.akteId,
    base: () => `/akten/${encodeURIComponent(props.akteId)}/antrag`,
    words: applicationWords,
    initial: () => props.data,
    load: () => loadApplication(untrack(() => props.akteId)),
    version: (current: ApplicationData) => current.draft.version,
  });
  const points = () => {
    const { preview } = data();
    return preview ? preview.openPoints.map((point) => describePoint(point, preview)) : [];
  };
  const parts = () => {
    const hrefs = points().map(({ href }) => href);
    const release = releasePart(hrefs.length, data().draft.approval !== null, () => (
      <Release app={app} data={data()} lost={lost()} approved={approved} />
    ));
    return data().preview
      ? [...editParts(app, data, (key) => countOpen(key, hrefs)), release]
      : [release];
  };
  return (
    <Sections
      app={app}
      title={m.application_page()}
      name={data().name}
      note={noteOf(data())}
      points={
        <Show when={data().preview}>
          <Points points={points()} hints={describeHints(data().draft)} />
        </Show>
      }
      parts={parts()}
    />
  );
};

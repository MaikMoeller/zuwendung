import { Link } from "@tanstack/solid-router";
import { buttonClass, linkClass, typedTextClass } from "@zuwendung/ui";
import { For, Show, untrack } from "solid-js";
import type { App } from "../antrag/action.ts";
import { createApp } from "../antrag/app.ts";
import { ApprovalSection } from "../antrag/approval.tsx";
import { DispatchSection } from "../antrag/dispatch.tsx";
import { LeftInputs, OutdatedNotice } from "../antrag/form-state.tsx";
import { PacketSection } from "../antrag/packet.tsx";
import { Section } from "../antrag/parts.tsx";
import { QuestionsSection } from "../antrag/questions.tsx";
import { TextsSection } from "../antrag/texts.tsx";
import { CoverSection, WaySection } from "../antrag/way.tsx";
import { m } from "../paraglide/messages.js";
import { ReportContents } from "./contents.tsx";
import { describeHint, describePoint } from "./describe.ts";
import { loadReport, reportBase } from "./load.ts";
import { FiguresSection, PeriodSection } from "./settings.tsx";
import type { ReportData, ReportPageData, ReportView } from "./types.ts";
import { reportWords } from "./words.ts";

const OpenPoints = (props: { report: ReportData; preview: ReportView }) => (
  <Section id="offen" title={m.open_points_title()}>
    <Show when={props.preview.openPoints.length} fallback={<p>{m.open_points_none()}</p>}>
      <ul>
        <For each={props.preview.openPoints}>
          {(point) => {
            const entry = () => describePoint(point, props.report);
            return (
              <li class={typedTextClass}>
                <a class={linkClass} href={entry().href}>
                  {entry().label}
                </a>
              </li>
            );
          }}
        </For>
      </ul>
    </Show>
    <Show when={props.report.hints.length}>
      <h3 class="font-semibold wrap-anywhere">{m.hints_title()}</h3>
      <ul>
        <For each={props.report.hints}>
          {(hint) => <li class={typedTextClass}>{describeHint(hint, props.report)}</li>}
        </For>
      </ul>
    </Show>
  </Section>
);

const Editor = (props: {
  app: App;
  data: ReportPageData;
  preview: ReportView;
  lost: boolean;
  approved: () => void;
}) => (
  <>
    <PeriodSection app={props.app} report={props.data.report} />
    <WaySection app={props.app} draft={props.data.report} />
    <Show when={props.data.report.way?.kind === "email"}>
      <CoverSection app={props.app} draft={props.data.report} />
    </Show>
    <TextsSection app={props.app} draft={props.data.report} />
    <QuestionsSection app={props.app} draft={props.data.report} />
    <FiguresSection app={props.app} report={props.data.report} />
    <OpenPoints report={props.data.report} preview={props.preview} />
    <ApprovalSection
      app={props.app}
      approval={props.data.report.approval}
      preview={props.preview}
      packet={props.data.packet}
      lost={props.lost}
      approved={props.approved}
      Contents={ReportContents}
      draftFile={(id) => `/api/zahlungen/belege/${encodeURIComponent(id)}/datei`}
    />
  </>
);

/** Why nothing can be edited, and what was sent or approved. */
const Locked = (props: { app: App; report: ReportData; packet: ReportPageData["packet"] }) => {
  const emailed = () => props.report.submission?.way === "email";
  const href = (path: string, checksum: string) =>
    `/api${props.app.base}/paket${path}?checksum=${encodeURIComponent(checksum)}`;
  return (
    <>
      <p>
        {props.report.obligation.fulfilledAt === null
          ? m.report_locked_delivery()
          : m.report_locked_fulfilled()}
      </p>
      <Show when={emailed() ? props.packet : null}>
        {(sent) => (
          <Section id="fassung" title={m.approved_version()}>
            <ReportContents
              view={sent()}
              pdfHref={href("/pdf", sent().checksum)}
              fileHref={(id) => href(`/dateien/${encodeURIComponent(id)}`, sent().checksum)}
            />
          </Section>
        )}
      </Show>
    </>
  );
};

export const ReportPage = (props: {
  akteId: string;
  obligationId: string;
  data: ReportPageData;
}) => {
  const base = () => reportBase(props.akteId, props.obligationId);
  const { app, data, lost, approved } = createApp({
    akteId: () => props.akteId,
    base,
    words: reportWords,
    initial: () => props.data,
    load: () => loadReport(untrack(base)),
    version: (current: ReportPageData) => current.report.version,
  });
  const report = () => data().report;
  const open = () => report().obligation.fulfilledAt === null;
  const byEmail = () =>
    report().submission?.status === "sent"
      ? report().submission?.way === "email"
      : report().way?.kind === "email";
  const packet = () => {
    const current = data().packet;
    return current && current.way?.kind !== "email" ? current : null;
  };
  return (
    <>
      <h1
        class="text-balance font-semibold font-title text-[1.75rem]/[2.125rem] wrap-anywhere md:text-2xl"
        id="bericht"
        tabindex={-1}
      >
        {m.report_title({ name: report().obligation.title })}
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
      <p class={typedTextClass}>{report().name}</p>
      <Show when={report().obligation.requirements}>
        <p class={typedTextClass}>
          <strong>{m.obligation_requirements()}</strong> {report().obligation.requirements}
        </p>
      </Show>
      <OutdatedNotice app={app} focusId="bericht" />
      <LeftInputs app={app} focusId="bericht" />
      <Show
        when={data().preview}
        fallback={<Locked app={app} report={report()} packet={data().packet} />}
      >
        {(preview) => (
          <Editor app={app} data={data()} preview={preview()} lost={lost()} approved={approved} />
        )}
      </Show>
      <Show when={byEmail()}>
        <DispatchSection app={app} draft={report()} open={open()} packet={data().packet} />
      </Show>
      <Show when={packet()}>
        {(current) => (
          <PacketSection
            app={app}
            submission={report().submission}
            open={open()}
            packet={current()}
            Contents={ReportContents}
          />
        )}
      </Show>
    </>
  );
};

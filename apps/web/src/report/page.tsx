import { typedTextClass } from "@zuwendung/ui";
import { Show, untrack } from "solid-js";
import type { App } from "../antrag/action.ts";
import { createApp } from "../antrag/app.ts";
import { ApprovalSection } from "../antrag/approval.tsx";
import { DispatchSection } from "../antrag/dispatch.tsx";
import { PacketSection } from "../antrag/packet.tsx";
import { countOpen } from "../antrag/part-state.ts";
import { Section } from "../antrag/parts.tsx";
import { Points } from "../antrag/points.tsx";
import { QuestionsSection } from "../antrag/questions.tsx";
import { openState, type Part, releasePart, Sections, unknownState } from "../antrag/sections.tsx";
import { TextsSection } from "../antrag/texts.tsx";
import { CoverSection, WaySection } from "../antrag/way.tsx";
import { m } from "../paraglide/messages.js";
import { ReportContents } from "./contents.tsx";
import { describeHint, describePoint } from "./describe.ts";
import { loadReport, reportBase } from "./load.ts";
import { FiguresSection, PeriodSection } from "./settings.tsx";
import type { ReportData, ReportPageData } from "./types.ts";
import { reportWords } from "./words.ts";

const editParts = (app: App, report: () => ReportData, open: (key: string) => number): Part[] => {
  const part = (key: string, label: string, content: Part["content"]): Part => ({
    key,
    label,
    state: openState(open(key)),
    content,
  });
  const period = part("zeitraum", m.report_period(), () => (
    <PeriodSection app={app} report={report()} />
  ));
  const periodUnknown = report().hints.some(({ code }) => code === "period_unknown");
  return [
    periodUnknown ? { ...period, state: unknownState() } : period,
    part("weg", m.part_way(), () => (
      <>
        <WaySection app={app} draft={report()} />
        <Show when={report().way?.kind === "email"}>
          <CoverSection app={app} draft={report()} />
        </Show>
      </>
    )),
    part("texte", m.report_texts_title(), () => <TextsSection app={app} draft={report()} />),
    part("fragen", m.questions_title(), () => <QuestionsSection app={app} draft={report()} />),
    part("zahlen", m.report_part_figures(), () => <FiguresSection app={app} report={report()} />),
  ];
};

/** Why nothing can be edited, and what was sent or approved. */
const Locked = (props: { app: App; report: ReportData; packet: ReportPageData["packet"] }) => {
  const emailed = () => props.report.submission?.way === "email";
  const href = (path: string, checksum: string) =>
    `/api${props.app.base}/paket${path}?checksum=${encodeURIComponent(checksum)}`;
  return (
    <>
      <p class="mb-6">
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

/** Stays in place from the approval to the result of the delivery, so no message gets lost. */
const Release = (props: {
  app: App;
  data: ReportPageData;
  lost: boolean;
  approved: () => void;
}) => {
  const report = () => props.data.report;
  const open = () => report().obligation.fulfilledAt === null;
  const byEmail = () =>
    report().submission?.status === "sent"
      ? report().submission?.way === "email"
      : report().way?.kind === "email";
  const packet = () => {
    const current = props.data.packet;
    return current && current.way?.kind !== "email" ? current : null;
  };
  return (
    <>
      <Show
        when={props.data.preview}
        fallback={<Locked app={props.app} report={report()} packet={props.data.packet} />}
      >
        {(preview) => (
          <ApprovalSection
            app={props.app}
            approval={report().approval}
            preview={preview()}
            packet={props.data.packet}
            lost={props.lost}
            approved={props.approved}
            Contents={ReportContents}
            draftFile={(id) => `/api/zahlungen/belege/${encodeURIComponent(id)}/datei`}
          />
        )}
      </Show>
      <Show when={byEmail()}>
        <DispatchSection
          app={props.app}
          draft={report()}
          open={open()}
          packet={props.data.packet}
        />
      </Show>
      <Show when={packet()}>
        {(current) => (
          <PacketSection
            app={props.app}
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
  const points = () =>
    (data().preview?.openPoints ?? []).map((point) => describePoint(point, report()));
  const hints = () => report().hints.map((hint) => describeHint(hint, report()));
  const parts = () => {
    const hrefs = points().map(({ href }) => href);
    const release = releasePart(hrefs.length, report().approval !== null, () => (
      <Release app={app} data={data()} lost={lost()} approved={approved} />
    ));
    return data().preview
      ? [...editParts(app, report, (key) => countOpen(key, hrefs)), release]
      : [release];
  };
  return (
    <Sections
      app={app}
      title={m.report_page()}
      name={report().name}
      note={`${report().obligation.title} · ${report().name}`}
      intro={
        <Show when={report().obligation.requirements}>
          <p class={`mt-3 ${typedTextClass}`}>
            <strong>{m.obligation_requirements()}</strong> {report().obligation.requirements}
          </p>
        </Show>
      }
      points={
        <Show when={data().preview}>
          <Points points={points()} hints={hints()} />
        </Show>
      }
      parts={parts()}
    />
  );
};

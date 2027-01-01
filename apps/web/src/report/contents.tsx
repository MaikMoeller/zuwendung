import { factsClass, typedTextClass } from "@zuwendung/ui";
import { For, Show } from "solid-js";
import { CoverText, FileList, TextList, WayFacts } from "../antrag/contents.tsx";
import type { ContentsProps } from "../antrag/types.ts";
import { dateLabel, eurosLabel } from "../funding.ts";
import { kindLabels } from "../granted/labels.ts";
import { m } from "../paraglide/messages.js";
import { deviationName } from "./describe.ts";
import { FiguresList, ReceiptList } from "./figures.tsx";
import type { ReportView } from "./types.ts";

const day = (value: string | null) => (value ? dateLabel(value) : m.unknown());
const period = (from: string | null, to: string | null) =>
  m.period_range({ from: day(from), to: day(to) });

const Head = (props: { view: ReportView }) => {
  const facts = (): [string, string][] => {
    const { view } = props;
    const { notice, obligation } = view;
    return [
      [m.club_name(), view.club ?? m.unknown()],
      [m.field_name(), view.name],
      [m.giver(), view.giver ?? m.unknown()],
      [m.obligation_kind(), kindLabels[obligation.kind]()],
      [m.entry_due(), day(obligation.due)],
      [m.reference(), notice.reference ?? m.unknown()],
      [m.notice_date(), day(notice.date)],
      [
        m.notice_granted(),
        notice.grantedCents === null ? m.unknown() : eurosLabel(notice.grantedCents),
      ],
      [m.project_period(), period(notice.periodFrom, notice.periodTo)],
      [m.report_period(), period(view.period.from, view.period.to)],
    ];
  };
  return (
    <dl class={factsClass}>
      <WayFacts view={props.view} />
      <For each={facts()}>
        {([term, value]) => (
          <div>
            <dt>{term}</dt>
            <dd class={typedTextClass}>{value}</dd>
          </div>
        )}
      </For>
    </dl>
  );
};

/** Everything that leaves the app with this version of a report. */
export const ReportContents = (props: ContentsProps<ReportView>) => (
  <>
    <Head view={props.view} />
    <CoverText view={props.view} />
    <h3 class="font-semibold wrap-anywhere">{m.report_texts_title()}</h3>
    <TextList texts={props.view.texts} />
    <h3 class="font-semibold wrap-anywhere">{m.report_figures()}</h3>
    <FiguresList figures={props.view.figures} />
    <Show when={props.view.explanations.length}>
      <h3 class="font-semibold wrap-anywhere">{m.report_explanations()}</h3>
      <For each={props.view.explanations} keyed={(entry) => entry.key}>
        {(entry) => (
          <div class="grid grid-cols-1 gap-3 border-border border-t py-4 wrap-anywhere">
            <h4 class="font-semibold wrap-anywhere">{deviationName(entry().key, props.view)}</h4>
            <p class={typedTextClass}>{entry().text}</p>
          </div>
        )}
      </For>
    </Show>
    <h3 class="font-semibold wrap-anywhere">{m.receipt_list()}</h3>
    <ReceiptList entries={props.view.receiptList} payments={props.view.payments} />
    <FileList
      pdf={props.view.pdf}
      files={props.view.files}
      pdfHref={props.pdfHref}
      fileHref={props.fileHref}
    />
  </>
);

import { Badge, menuItemClass } from "@zuwendung/ui";
import { createMemo, Show, untrack } from "solid-js";
import { LeftInputs, OutdatedNotice } from "../antrag/form-state.tsx";
import { Tabs } from "../frame/tabs.tsx";
import { HistoryEntries } from "../history.tsx";
import { leadStep } from "../next-step.ts";
import { m } from "../paraglide/messages.js";
import { createDetails, DetailsNotice, DetailsSection } from "../record/details.tsx";
import { Glance } from "../record/glance.tsx";
import { RecordHead, RecordLayout } from "../record/page.tsx";
import { createStatusChange, StatusMessages } from "../record/status.tsx";
import { Changes, GiverExperience } from "../search/changes.tsx";
import { CasesSection } from "./cases.tsx";
import { DocumentsSection } from "./documents.tsx";
import { DutiesSection } from "./duties.tsx";
import { FitSection } from "./fit-section.tsx";
import { KeyDataSection } from "./key-data.tsx";
import { LeadNextStep } from "./lead-step.tsx";
import { loadProgram, type ProgramData } from "./load.ts";
import { createPage } from "./page.ts";
import { PrioritySection } from "./priority.tsx";
import { priorityLabels } from "./words.ts";

const PriorityBadge = (props: { data: ProgramData }) => {
  const text = () => {
    const { priority, priorityProposal } = props.data.fit;
    if (priority) return m.priority_badge({ value: priorityLabels[priority.priority]() });
    return (
      priorityProposal &&
      m.priority_suggested({ value: priorityLabels[priorityProposal.priority]() })
    );
  };
  return <Show when={text()}>{(shown) => <Badge>{shown()}</Badge>}</Show>;
};

const LeadGlance = (props: { data: ProgramData }) => {
  const rate = () => props.data.row.fundingRate;
  return (
    <Glance
      row={props.data.row}
      today={props.data.today}
      facts={
        <div>
          <dt>{m.rate_label()}</dt>
          <dd>{rate() === null ? m.unknown() : m.rate_value({ rate: rate() ?? 0 })}</dd>
        </div>
      }
    />
  );
};

const createLead = (props: { loaded: ProgramData }) => {
  const id = untrack(() => props.loaded.row.id);
  const { work, data } = createPage(
    () => props.loaded,
    () => loadProgram(id),
  );
  const details = createDetails(work);
  const change = createStatusChange(work, "treffer", () => data().row);
  // The message about the last decision stays although no proposal is left.
  const proposals = createMemo<boolean>((before = false) => before || data().changes.length > 0);
  const fresh = () => data().row.status === "neu";
  return { work, data, details, change, proposals, fresh };
};
type LeadPage = ReturnType<typeof createLead>;

const LeadTabs = (props: { page: LeadPage }) => {
  const { work, data, details, change, fresh } = untrack(() => props.page);
  const again = () =>
    leadStep({ ...data(), row: data().row }).kind === "akte" && change.form() !== "verfolgen";
  return (
    <Tabs
      tabs={[
        {
          key: "passung",
          label: m.fit_title(),
          content: () => (
            <>
              <FitSection work={work} data={data()} />
              <PrioritySection work={work} data={data()} />
            </>
          ),
        },
        {
          key: "angaben",
          label: m.details_tab(),
          content: () => (
            <>
              <div class="mb-8">
                <DetailsSection
                  group="treffer"
                  row={data().row}
                  today={data().today}
                  details={details}
                  editable={fresh()}
                />
              </div>
              <KeyDataSection work={work} data={data()} />
            </>
          ),
        },
        {
          key: "unterlagen",
          label: m.documents_title(),
          content: () => (
            <>
              <DocumentsSection work={work} data={data()} />
              <DutiesSection work={work} data={data()} />
            </>
          ),
        },
        {
          key: "verlauf",
          label: m.history(),
          content: () => (
            <>
              <CasesSection work={work} data={data()} again={again()} />
              <GiverExperience experience={data().experience} />
              <HistoryEntries entries={data().history} />
            </>
          ),
        },
      ]}
    />
  );
};

export const ProgramPage = (props: { loaded: ProgramData }) => {
  const page = createLead(props);
  const { work, data, details, change, proposals, fresh } = page;
  return (
    <RecordLayout
      head={
        <RecordHead
          group="treffer"
          row={data().row}
          badges={<PriorityBadge data={data()} />}
          hasMenu={fresh() && !details.editing()}
          menu={
            <button type="button" class={menuItemClass} onClick={() => void details.openFromMenu()}>
              {m.edit_details()}
            </button>
          }
        />
      }
      notices={
        <>
          <DetailsNotice details={details} />
          <OutdatedNotice app={work} focusId="funding-heading" />
          <LeftInputs app={work} focusId="funding-heading" />
        </>
      }
      step={
        <>
          <LeadNextStep work={work} data={data()} change={change} locked={details.editing()} />
          <StatusMessages change={change} />
          <Show when={proposals()}>
            <div class="mt-6">
              <Changes changes={data().changes} work={work} />
            </div>
          </Show>
        </>
      }
      glance={<LeadGlance data={data()} />}
    >
      <LeadTabs page={page} />
    </RecordLayout>
  );
};

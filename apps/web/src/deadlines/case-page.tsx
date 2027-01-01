import { Link } from "@tanstack/solid-router";
import { linkClass, menuItemClass } from "@zuwendung/ui";
import { Show, untrack } from "solid-js";
import { LeftInputs, OutdatedNotice } from "../antrag/form-state.tsx";
import { CaseFitSections } from "../fit/case-fit.tsx";
import { MatchingSection } from "../fit/matching.tsx";
import { createPage } from "../fit/page.ts";
import { type Tab, Tabs } from "../frame/tabs.tsx";
import { AllocationsSection } from "../granted/allocations.tsx";
import { ObligationsSection } from "../granted/obligations.tsx";
import { PlanSection } from "../granted/plan.tsx";
import { HistoryEntries } from "../history.tsx";
import { caseStep } from "../next-step.ts";
import { m } from "../paraglide/messages.js";
import { createDetails, DetailsNotice, DetailsSection } from "../record/details.tsx";
import { Glance } from "../record/glance.tsx";
import { RecordHead, RecordLayout } from "../record/page.tsx";
import { createStatusChange, StatusMessages } from "../record/status.tsx";
import { AssigneeSection } from "./assignee.tsx";
import { CaseNextStep, closeCase, leadsToApplication } from "./case-step.tsx";
import { EntriesSection } from "./entries.tsx";
import { loadCase } from "./load.ts";
import { NoteSection } from "./note.tsx";
import { NoticeSection } from "./notice.tsx";
import { personName } from "./people.tsx";
import { Progress } from "./progress.tsx";
import type { CaseData } from "./types.ts";

const createCase = (props: { loaded: CaseData }) => {
  const id = untrack(() => props.loaded.row.id);
  const { work, data } = createPage(
    () => props.loaded,
    () => loadCase(id),
    id,
  );
  const details = createDetails(work);
  const change = createStatusChange(work, "akten", () => data().row);
  return { work, data, details, change };
};
type Page = ReturnType<typeof createCase>;

const CaseMenu = (props: { page: Page }) => {
  const { data, details, change } = untrack(() => props.page);
  const closable = () =>
    data().row.status === "bewilligt" && caseStep(data()).kind !== "abschliessen";
  return (
    <>
      <button type="button" class={menuItemClass} onClick={() => void details.openFromMenu()}>
        {m.edit_details()}
      </button>
      <Show when={closable()}>
        <button type="button" class={menuItemClass} onClick={() => void closeCase(data(), change)}>
          {m.close_external()}
        </button>
      </Show>
      <Show when={data().row.status === "entwurf"}>
        <button type="button" class={menuItemClass} onClick={() => change.open("verwerfen")}>
          {m.discard()}
        </button>
      </Show>
    </>
  );
};

const CaseGlance = (props: { data: CaseData }) => (
  <Glance
    row={props.data.row}
    today={props.data.today}
    facts={
      <div>
        <dt>{m.assignee()}</dt>
        <dd>{personName(props.data.assignee)}</dd>
      </div>
    }
    links={
      <>
        <Show when={props.data.row.trefferId}>
          {(id) => (
            <Link class={linkClass} to="/treffer/$id" params={{ id: id() }}>
              {m.open_lead()}
            </Link>
          )}
        </Show>
        <Show when={!leadsToApplication(caseStep(props.data))}>
          <Link class={linkClass} to="/akten/$id/antrag" params={{ id: props.data.row.id }}>
            {m.open_application()}
          </Link>
        </Show>
      </>
    }
  />
);

/** Parts that only an approved or closed case has */
const grantedTabs = ({ work, data }: Page): Tab[] => [
  {
    key: "bescheid",
    label: m.notice_title(),
    content: () => (
      <Show when={data().notice}>
        {(notice) => <NoticeSection work={work} notice={notice()} />}
      </Show>
    ),
  },
  {
    key: "pflichten",
    label: m.obligations_title(),
    count: data().granted?.obligations.filter(({ fulfilledAt }) => fulfilledAt === null).length,
    content: () => (
      <>
        <Show when={data().expected.length}>
          <MatchingSection work={work} trefferId={data().row.trefferId} duties={data().expected} />
        </Show>
        <Show when={data().granted}>
          {(granted) => (
            <ObligationsSection
              work={work}
              obligations={granted().obligations}
              today={data().today}
            />
          )}
        </Show>
      </>
    ),
  },
  {
    key: "kostenplan",
    label: m.plan_tab(),
    content: () => (
      <Show when={data().granted}>
        {(granted) => <PlanSection work={work} plan={granted().plan} />}
      </Show>
    ),
  },
  {
    key: "zuordnungen",
    label: m.allocations_title(),
    content: () => (
      <Show when={data().granted}>
        {(granted) => <AllocationsSection work={work} granted={granted()} />}
      </Show>
    ),
  },
];

const caseTabs = (page: Page): Tab[] => {
  const { work, data, details } = page;
  return [
    {
      key: "ueberblick",
      label: m.overview_tab(),
      content: () => (
        <>
          <EntriesSection work={work} data={data()} readOnly={data().row.status === "verworfen"} />
          <NoteSection work={work} row={data().row} locked={details.editing()} />
          <AssigneeSection work={work} data={data()} locked={details.editing()} />
        </>
      ),
    },
    ...(data().notice ? grantedTabs(page) : []),
    {
      key: "angaben",
      label: m.details_tab(),
      content: () => (
        <DetailsSection
          group="akten"
          row={data().row}
          today={data().today}
          details={details}
          editable
        />
      ),
    },
    ...(data().fit.trefferId
      ? [
          {
            key: "passung",
            label: m.fit_title(),
            content: () => <CaseFitSections fit={data().fit} />,
          },
        ]
      : []),
    {
      key: "verlauf",
      label: m.history(),
      content: () => <HistoryEntries entries={data().history} />,
    },
  ];
};

export const CasePage = (props: { loaded: CaseData }) => {
  const page = createCase(props);
  const { work, data, details, change } = page;
  return (
    <RecordLayout
      head={
        <>
          <RecordHead
            group="akten"
            row={data().row}
            hasMenu={!details.editing()}
            menu={<CaseMenu page={page} />}
          />
          <Show when={data().row.external}>
            <p class="mt-2 text-sm">{m.external_case()}</p>
          </Show>
          <Progress status={data().row.status} />
        </>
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
          <CaseNextStep work={work} data={data()} change={change} locked={details.editing()} />
          <StatusMessages change={change} />
        </>
      }
      glance={<CaseGlance data={data()} />}
    >
      <Tabs tabs={caseTabs(page)} />
    </RecordLayout>
  );
};

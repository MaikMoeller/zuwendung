import { notFound } from "@tanstack/solid-router";
import { createSignal, Show, untrack } from "solid-js";
import { LeftInputs, OutdatedNotice } from "../antrag/form-state.tsx";
import { api } from "../api.ts";
import { CaseFitSections } from "../fit/case-fit.tsx";
import { get } from "../fit/load.ts";
import { MatchingSection } from "../fit/matching.tsx";
import { createPage } from "../fit/page.ts";
import type { CaseFit, ExpectedDuty } from "../fit/types.ts";
import { FundingDetail } from "../funding-detail.tsx";
import { AllocationsSection } from "../granted/allocations.tsx";
import { loadGranted } from "../granted/load.ts";
import { ObligationsSection } from "../granted/obligations.tsx";
import { PlanSection } from "../granted/plan.tsx";
import { AssigneeSection } from "./assignee.tsx";
import { EntriesSection } from "./entries.tsx";
import { NoticeSection } from "./notice.tsx";
import type { CaseData } from "./types.ts";

export const loadCase = async (id: string): Promise<CaseData> => {
  const base = `/akten/${encodeURIComponent(id)}`;
  const result = await api<Omit<CaseData, "granted" | "fit" | "expected">>(base);
  if (result.ok) {
    // Only approved and closed cases have obligations, a plan and allocations.
    const approved = Boolean(result.data.notice);
    const [granted, fit, expected] = await Promise.all([
      approved ? loadGranted(base) : null,
      get<CaseFit>(`${base}/passung`),
      approved ? get<{ rows: ExpectedDuty[] }>(`${base}/erwartete-pflichten`) : null,
    ]);
    return { ...result.data, granted, fit, expected: expected?.rows ?? [] };
  }
  if (result.status === 404) throw notFound();
  throw new Error("Case unavailable");
};

export const CasePage = (props: { loaded: CaseData }) => {
  const id = untrack(() => props.loaded.row.id);
  const { work, data } = createPage(
    () => props.loaded,
    () => loadCase(id),
    id,
  );
  const [formOpen, setFormOpen] = createSignal(false);
  return (
    <FundingDetail
      group="akten"
      row={data().row}
      today={data().today}
      history={data().history}
      refresh={() => work.reload()}
      onEditing={setFormOpen}
    >
      <OutdatedNotice app={work} focusId="funding-heading" />
      <LeftInputs app={work} focusId="funding-heading" />
      <AssigneeSection work={work} data={data()} locked={formOpen()} />
      <EntriesSection work={work} data={data()} readOnly={data().row.status === "verworfen"} />
      <Show when={data().notice}>
        {(notice) => <NoticeSection work={work} notice={notice()} />}
      </Show>
      <Show when={data().expected.length}>
        <MatchingSection work={work} trefferId={data().row.trefferId} duties={data().expected} />
      </Show>
      <Show when={data().granted}>
        {(granted) => (
          <>
            <ObligationsSection
              work={work}
              obligations={granted().obligations}
              today={data().today}
            />
            <PlanSection work={work} plan={granted().plan} />
            <AllocationsSection work={work} granted={granted()} />
          </>
        )}
      </Show>
      <Show when={data().fit.trefferId}>
        <CaseFitSections fit={data().fit} />
      </Show>
    </FundingDetail>
  );
};

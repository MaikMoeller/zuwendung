import { notFound, useBlocker } from "@tanstack/solid-router";
import { createSignal, flush, Show, untrack } from "solid-js";
import { createInputs } from "../antrag/field.ts";
import { LeftInputs, OutdatedNotice } from "../antrag/form-state.tsx";
import { createState } from "../antrag/state.ts";
import { api } from "../api.ts";
import { CaseFitSections } from "../fit/case-fit.tsx";
import { get } from "../fit/load.ts";
import { MatchingSection } from "../fit/matching.tsx";
import type { CaseFit, ExpectedDuty } from "../fit/types.ts";
import { focus } from "../forms.tsx";
import { FundingDetail } from "../funding-detail.tsx";
import { AllocationsSection } from "../granted/allocations.tsx";
import { loadGranted } from "../granted/load.ts";
import { ObligationsSection } from "../granted/obligations.tsx";
import { PlanSection } from "../granted/plan.tsx";
import { m } from "../paraglide/messages.js";
import { AssigneeSection } from "./assignee.tsx";
import { EntriesSection } from "./entries.tsx";
import { NoticeSection } from "./notice.tsx";
import type { CaseData } from "./types.ts";
import type { Work } from "./work.ts";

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

/** Reloads in place, because a failing route loader would take all typed input with it. */
const createWork = (loaded: () => CaseData) => {
  const inputs = createInputs();
  const akteId = untrack(() => loaded().row.id);
  const { data, outdated, reload } = createState(
    loaded,
    () => loadCase(akteId),
    () => inputs.remember(),
  );
  const work: Work = {
    akteId,
    base: `/akten/${encodeURIComponent(akteId)}`,
    inputs,
    reload: async (settle) => {
      const before = untrack(inputs.left).length;
      const current = await reload(settle);
      flush();
      // The focused field may be among those that are gone.
      if (untrack(inputs.left).length > before && document.activeElement === document.body)
        focus("eingaben");
      return current;
    },
    outdated,
  };
  useBlocker({
    shouldBlockFn: ({ current, next }) =>
      current.pathname !== next.pathname &&
      untrack(inputs.unsaved) &&
      !window.confirm(m.leave_confirm()),
    enableBeforeUnload: () => untrack(inputs.unsaved),
  });
  return { work, data };
};

export const CasePage = (props: { loaded: CaseData }) => {
  const { work, data } = createWork(() => props.loaded);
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

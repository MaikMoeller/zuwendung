import { notFound, useBlocker } from "@tanstack/solid-router";
import { createSignal, flush, Show, untrack } from "solid-js";
import { createInputs } from "../antrag/field.ts";
import { LeftInputs, OutdatedNotice } from "../antrag/form-state.tsx";
import { createState } from "../antrag/state.ts";
import { api } from "../api.ts";
import { focus } from "../forms.tsx";
import { FundingDetail } from "../funding-detail.tsx";
import { m } from "../paraglide/messages.js";
import { AssigneeSection } from "./assignee.tsx";
import { EntriesSection } from "./entries.tsx";
import { NoticeSection } from "./notice.tsx";
import type { CaseData } from "./types.ts";
import type { Work } from "./work.ts";

export const loadCase = async (id: string) => {
  const result = await api<CaseData>(`/akten/${encodeURIComponent(id)}`);
  if (result.ok) return result.data;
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
    </FundingDetail>
  );
};

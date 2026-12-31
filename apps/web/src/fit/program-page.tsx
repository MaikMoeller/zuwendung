import { untrack } from "solid-js";
import { LeftInputs, OutdatedNotice } from "../antrag/form-state.tsx";
import { FundingDetail } from "../funding-detail.tsx";
import { DocumentsSection } from "./documents.tsx";
import { DutiesSection } from "./duties.tsx";
import { FitSection } from "./fit-section.tsx";
import { KeyDataSection } from "./key-data.tsx";
import { loadProgram, type ProgramData } from "./load.ts";
import { createPage } from "./page.ts";
import { PrioritySection } from "./priority.tsx";

export const ProgramPage = (props: { loaded: ProgramData }) => {
  const id = untrack(() => props.loaded.row.id);
  const { work, data } = createPage(
    () => props.loaded,
    () => loadProgram(id),
  );
  // Without `refresh`: following a lead still opens the new case.
  return (
    <FundingDetail
      group="treffer"
      row={data().row}
      today={data().today}
      akteId={data().akteId}
      history={data().history}
    >
      <OutdatedNotice app={work} focusId="funding-heading" />
      <LeftInputs app={work} focusId="funding-heading" />
      <KeyDataSection work={work} data={data()} />
      <FitSection work={work} data={data()} />
      <PrioritySection work={work} data={data()} />
      <DocumentsSection work={work} data={data()} />
      <DutiesSection work={work} data={data()} />
    </FundingDetail>
  );
};

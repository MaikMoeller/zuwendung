import { untrack } from "solid-js";
import { LeftInputs, OutdatedNotice } from "../antrag/form-state.tsx";
import { FundingDetail } from "../funding-detail.tsx";
import { Changes, GiverExperience } from "../search/changes.tsx";
import { CasesSection } from "./cases.tsx";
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
  return (
    <FundingDetail
      group="treffer"
      row={data().row}
      today={data().today}
      history={data().history}
      top={<Changes changes={data().changes} work={work} />}
    >
      <OutdatedNotice app={work} focusId="funding-heading" />
      <LeftInputs app={work} focusId="funding-heading" />
      <KeyDataSection work={work} data={data()} />
      <FitSection work={work} data={data()} />
      <PrioritySection work={work} data={data()} />
      <DocumentsSection work={work} data={data()} />
      <DutiesSection work={work} data={data()} />
      <CasesSection work={work} data={data()} />
      <GiverExperience experience={data().experience} />
    </FundingDetail>
  );
};

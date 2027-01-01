import type { Access } from "../accesses.ts";
import { aktenService } from "../akten.ts";
import type { Db } from "../db/open.ts";
import { assignmentFor, entriesFor, openRows, peopleFor } from "../deadlines/read.ts";
import { changeDeadline, createDeadline } from "../deadlines/service.ts";
import { trefferService } from "../treffer.ts";
import { applicationTools } from "./application-tools.ts";
import { searchFitTools, writingFitTools } from "./fit-tools.ts";
import { reportTools } from "./report-tools.ts";
import { ratingListTools, searchRunTools } from "./search-tools.ts";
import type { Tools } from "./server.ts";
import { leadView } from "./views.ts";

/** Funder and idea are identifiers of the app, assistants work with the case itself. */
const caseView = <T extends { giverId: string | null; ideaId: string | null }>({
  giverId: _giver,
  ideaId: _idea,
  ...row
}: T) => row;

const shownCase = <T extends object>(result: T) =>
  "row" in result
    ? { ...result, row: caseView(result.row as { giverId: string | null; ideaId: string | null }) }
    : result;

export const fundingTools = (db: Db, now: () => number) => {
  const leads = trefferService(db, now);
  const cases = aktenService(db, now);
  const application = applicationTools(db, now);
  const create = createDeadline(db, now);
  const change = changeDeadline(db, now);
  const reports = reportTools(db, now);
  const searchFit = searchFitTools(db, now);
  const searchRun = searchRunTools(db, now);
  const writingFit = writingFitTools(db, now);
  return ({ personId, name, right }: Access): Tools => {
    const search: Extract<Tools, { right: "suche" }>["actions"] = {
      ...searchFit({ personId, name, right }),
      ...searchRun({ personId, name, right }),
      listLeads: ({ status }) => ({ rows: leads.list(status).map((row) => leadView(db, row)) }),
    };
    if (right === "suche") return { right, actions: search };
    return {
      right,
      actions: {
        ...search,
        ...reports({ personId, name }),
        ...writingFit({ personId, name }),
        ...ratingListTools(db),
        listCases: ({ status }) => ({
          rows: cases.list(status).map((row) => {
            const { notes: _notes, ...summary } = caseView(row);
            return summary;
          }),
        }),
        readCase: ({ id }) => {
          const entry = cases.get(id);
          return entry ? { row: caseView(entry.row) } : { error: "not_found" };
        },
        patchCase: ({ id, ...input }) => shownCase(cases.patch(personId, name, id, input)),
        appendNote: ({ id, note }) => shownCase(cases.appendNote(personId, name, id, note)),
        ...application({ personId, name }),
        readEntries: ({ akteId }) => {
          if (akteId !== undefined && !cases.get(akteId)) return { error: "not_found" };
          const people = peopleFor(db);
          return {
            people,
            entries: entriesFor(db, people, akteId),
            applicationDeadlines: openRows(db).filter(
              (row) =>
                row.kind === "antragsfrist" && (akteId === undefined || row.akteId === akteId),
            ),
            ...(akteId !== undefined && { assignee: assignmentFor(db, akteId) }),
          };
        },
        createEntry: ({ akteId, ...input }) => create(personId, akteId, input, name),
        updateEntry: ({ akteId, entryId, ...input }) =>
          change(personId, akteId, entryId, input, name),
      },
    };
  };
};

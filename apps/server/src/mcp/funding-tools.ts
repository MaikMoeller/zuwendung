import { characterCount, costTotals } from "@zuwendung/foerderung";
import type { Access } from "../accesses.ts";
import { aktenService } from "../akten.ts";
import { documents, draftService, readDraft } from "../application/draft.ts";
import { portalPacket } from "../application/preview.ts";
import type { Db } from "../db/open.ts";
import { assignmentFor, entriesFor, openRows, peopleFor } from "../deadlines/read.ts";
import { changeDeadline, createDeadline } from "../deadlines/service.ts";
import { trefferService } from "../treffer.ts";
import { reportTools } from "./report-tools.ts";
import type { Tools } from "./server.ts";

export const fundingTools = (db: Db, now: () => number) => {
  const leads = trefferService(db, now);
  const cases = aktenService(db, now);
  const drafts = draftService(db, now);
  const library = documents(db);
  const create = createDeadline(db, now);
  const change = changeDeadline(db, now);
  const reports = reportTools(db, now);
  return ({ personId, name, right }: Access): Tools => {
    const search: Extract<Tools, { right: "suche" }>["actions"] = {
      listLeads: ({ status }) => ({ rows: leads.list(status) }),
      createLead: (input) => {
        const result = leads.create(personId, input, name);
        if (result.error !== "duplicate" || right === "schreiben") return result;
        return {
          error: "duplicate",
          matches: result.matches.filter((match) => match.group === "treffer"),
        };
      },
    };
    if (right === "suche") return { right, actions: search };
    return {
      right,
      actions: {
        ...search,
        ...reports({ personId, name }),
        listCases: ({ status }) => ({
          rows: cases.list(status).map(({ notes: _notes, ...summary }) => summary),
        }),
        readCase: ({ id }) => {
          const entry = cases.get(id);
          return entry ? { row: entry.row } : { error: "not_found" };
        },
        patchCase: ({ id, ...input }) => cases.patch(personId, name, id, input),
        appendNote: ({ id, note }) => cases.appendNote(personId, name, id, note),
        readApplication: ({ id }) => {
          const draft = readDraft(db, id);
          if (!draft) return { error: "not_found" };
          return {
            ...draft.content,
            version: draft.version,
            texts: draft.content.texts.map((text) => ({
              ...text,
              characters: characterCount(text.text),
            })),
            totals: costTotals(draft.content.cost.items),
            files: draft.files.map(({ name, type, content }) => ({
              name,
              type,
              size: content.length,
            })),
            documents: Object.fromEntries(
              library.list().map(({ id, name, type, size }) => [id, { name, type, size }]),
            ),
          };
        },
        writeText: ({ id, ...input }) => drafts.writeText(personId, id, input, name),
        writeCover: ({ id, ...input }) => drafts.writeCover(personId, id, input, name),
        writeCosts: ({ id, ...input }) => drafts.writeCosts(personId, id, input, name),
        askQuestion: ({ id, ...input }) => drafts.askQuestion(personId, id, input, name),
        selectDocument: ({ id, ...input }) => drafts.selectDocument(personId, id, input, name),
        readPortalPacket: ({ id }) => portalPacket(db, id),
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

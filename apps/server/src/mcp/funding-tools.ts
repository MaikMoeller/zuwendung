import type { Access } from "../accesses.ts";
import { aktenService } from "../akten.ts";
import type { Db } from "../db/open.ts";
import { trefferService } from "../treffer.ts";
import type { Tools } from "./server.ts";

export const fundingTools = (db: Db, now: () => number) => {
  const leads = trefferService(db, now);
  const cases = aktenService(db, now);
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
        listCases: ({ status }) => ({
          rows: cases.list(status).map(({ notes: _notes, ...summary }) => summary),
        }),
        readCase: ({ id }) => {
          const entry = cases.get(id);
          return entry ? { row: entry.row } : { error: "not_found" };
        },
        patchCase: ({ id, ...input }) => cases.patch(personId, name, id, input),
        appendNote: ({ id, note }) => cases.appendNote(personId, name, id, note),
      },
    };
  };
};

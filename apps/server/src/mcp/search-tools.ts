import { berlinDay } from "@zuwendung/foerderung";
import { z } from "zod";
import type { Db } from "../db/open.ts";
import { proposeChangeOf } from "../suche/changes.ts";
import { limits, proposeChange, proposeRating, reportRun, sourceReports } from "../suche/input.ts";
import { openPairs } from "../suche/pairs.ts";
import { type Access, readOrder, runService } from "../suche/run.ts";
import type { Register, Result } from "./tool.ts";

const nothing = z.strictObject({});

type Action<S extends z.ZodType> = (args: z.output<S>) => Result;
export type SearchRunActions = {
  readOrder: Action<typeof nothing>;
  reportSources: Action<typeof sourceReports>;
  proposeChange: Action<typeof proposeChange>;
  proposeNewRating: Action<typeof proposeRating>;
  reportRun: Action<typeof reportRun>;
};
export type RatingListActions = { listOpenRatings: Action<typeof nothing> };

export const searchRunTools = (db: Db, now: () => number) => {
  const run = runService(db, now);
  const propose = proposeChangeOf(db, now);
  return (access: Access): SearchRunActions => ({
    readOrder: () => readOrder(db, berlinDay(now()), access.right),
    reportSources: (data) => run.checks(access, data),
    proposeChange: (data) => propose(access.personId, access.name, data),
    proposeNewRating: (data) => run.rate(access, data),
    reportRun: (data) => run.report(access, data),
  });
};

/** The writing right reads every text, so its list also knows about internal changes. */
export const ratingListTools = (db: Db): RatingListActions => ({
  listOpenRatings: () => {
    const rows = openPairs(db, "schreiben");
    return { rows: rows.slice(0, limits.batch), total: rows.length };
  },
});

export const registerSearchRunTools = (register: Register, actions: SearchRunActions) => {
  register(
    "suchauftrag_lesen",
    "Liest, was heute fällig ist: Teile der Suche, Quellen und offene Neubewertungen. Lange Listen kommen in Teilen, die Gesamtzahl steht dabei.",
    nothing,
    true,
    actions.readOrder,
  );
  register(
    "quellen_melden",
    "Meldet das Ergebnis geprüfter Quellen aus dem Suchauftrag. Gespeichert wird alles oder nichts. Eine nicht prüfbare Quelle wird nach sieben Tagen wieder fällig.",
    sourceReports,
    false,
    actions.reportSources,
  );
  register(
    "aenderung_vorschlagen",
    "Schlägt für einen vorhandenen Treffer einen neuen Wert mit Fundstelle, Quelle und Prüfdatum vor. Bei der Frist nenne alle fünf Angaben. Über die Annahme entscheidet eine Person in der App.",
    proposeChange,
    false,
    actions.proposeChange,
  );
  register(
    "neubewertung_vorschlagen",
    "Schlägt eine Bewertung für ein offenes Paar aus Bedingung und Verein oder Idee vor. Nenne den gelesenen Stand mit conditionVersion und subjectStamp. Ungeklärtes bleibt unklar.",
    proposeRating,
    false,
    actions.proposeNewRating,
  );
  register(
    "suchlauf_melden",
    "Meldet einen Lauf mit den erledigten Teilen, Zahlen und einer kurzen Bemerkung ohne Personendaten. Nicht genannte Teile bleiben fällig.",
    reportRun,
    false,
    actions.reportRun,
  );
};

export const registerRatingListTools = (register: Register, actions: RatingListActions) =>
  register(
    "neubewertungen_lesen",
    "Listet offene Bewertungen auf. Berücksichtigt auch Änderungen an internen Angaben.",
    nothing,
    true,
    actions.listOpenRatings,
  );

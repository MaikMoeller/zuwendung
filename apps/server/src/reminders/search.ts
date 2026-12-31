import type { ChangeGroup } from "@zuwendung/foerderung";
import type { Db } from "../db/open.ts";
import { openChanges } from "../suche/changes.ts";
import { giverNames } from "../suche/givers.ts";
import { missingSince } from "../suche/run.ts";
import { settingOf } from "../suche/setting.ts";
import { sourceRows } from "../suche/sources.ts";
import { date, link, type Message, text } from "./text.ts";

type ReadDb = Pick<Db, "select">;
type Change = ReturnType<typeof openChanges>[number];

const groupNames: Record<ChangeGroup, string> = {
  frist: "Frist",
  foerderhoehe: "Förderhöhe",
  foerderart: "Förderart",
  foerderquote: "Förderquote",
  eigenanteil: "Eigenanteil",
  foerderfaehige_kosten: "Förderfähige Kosten",
  beginn_vor_bewilligung: "Beginn vor Bewilligung",
  berichtspflichten: "Berichtspflichten",
  bedingung_geaendert: "Bedingung geändert",
  bedingung_neu: "Neue Bedingung",
  bedingung_entfallen: "Bedingung entfallen",
};

const changeMark = ({ id }: Pick<Change, "id">) => JSON.stringify(["change", id]);

/** Nobody can accept an outdated proposal, so it stays silent until its old value is back. */
const unreported = (db: ReadDb, marks: ReadonlySet<string>) =>
  openChanges(db).filter((row) => !row.outdated && !marks.has(changeMark(row)));

const deadline = (values: Record<string, unknown>) =>
  values.deadlineState === "laufend"
    ? "laufend"
    : date(typeof values.deadline === "string" ? values.deadline : null);

const runLine = (day: string, url: string) =>
  `Der letzte Suchlauf war am ${date(day)}. Seit mehr als zehn Tagen fehlt der nächste. · ${url}/suche`;

/**
 * An unsent mail without the reminder of a missing run, null when it holds none. A line about a
 * programme always starts with its name and ends with its link, so the whole line decides.
 */
export const withoutRunLine = (mail: { subject: string; body: string }, url: string) => {
  const kept = mail.body.split("\n").filter((line) => {
    const day = /^Der letzte Suchlauf war am (\d\d)\.(\d\d)\.(\d{4})\./.exec(line);
    return !day || line !== runLine(`${day[3]}-${day[2]}-${day[1]}`, url);
  });
  const body = kept.join("\n").trim();
  return body === mail.body ? null : { subject: mail.subject.replace(/, Lauf fehlt$/, ""), body };
};

/** Changed deadlines cannot wait for the weekly mail. A missing run is told once per run. */
export const searchMorning = (
  db: ReadDb,
  today: string,
  url: string,
  marks: ReadonlySet<string>,
): Message[] => {
  const changes = unreported(db, marks).filter(({ group }) => group === "frist");
  const missing = missingSince(db, today);
  const runMark = missing && JSON.stringify(["run", missing.runId, missing.since]);
  const reportRun = missing && runMark && !marks.has(runMark);
  const lines = [
    ...changes.map((row) => {
      const [before, after] = [deadline(row.old), deadline(row.new)];
      // The date can stay while the rule behind it changes.
      const shift = before === after ? `${after}, Regel geändert` : `${before} → ${after}`;
      return `${text(row.trefferName)} · Vorschlag für die Frist: ${shift} · ${link(url, "treffer", row.trefferId)}`;
    }),
    ...(reportRun ? [runLine(missing.day, url)] : []),
  ];
  const counts = [
    changes.length === 1 ? "1 geänderte Frist" : "",
    changes.length > 1 ? `${changes.length} geänderte Fristen` : "",
    reportRun ? "Lauf fehlt" : "",
  ].filter(Boolean);
  return lines.length
    ? [
        {
          subject: `Suche: ${counts.join(", ")}`,
          body: lines.join("\n"),
          marks: [...changes.map(changeMark), ...(reportRun ? [runMark] : [])],
          shifts: [],
        },
      ]
    : [];
};

/** What the search left for people. While it is paused only proposals already made remain. */
export const searchWeek = (
  db: ReadDb,
  today: string,
  url: string,
  marks: ReadonlySet<string>,
): { sections: string[]; marks: string[] } => {
  const changes = unreported(db, marks).filter(({ group }) => group !== "frist");
  const { paused } = settingOf(db);
  const sources = sourceRows(db, today);
  const manual = sources.filter(({ manualDue }) => manualDue);
  const unreadable = sources.filter(
    ({ lastResult, rhythm }) => !paused && lastResult === "nicht_pruefbar" && rhythm !== "aus",
  ).length;
  const missing = missingSince(db, today);
  const names = giverNames(db);
  const sections = [
    changes.length
      ? [
          "Änderungsvorschläge",
          ...changes.map(
            (row) =>
              `${text(row.trefferName)} · ${groupNames[row.group]} · ${link(url, "treffer", row.trefferId)}`,
          ),
        ].join("\n")
      : "",
    manual.length
      ? [
          "Quellen von Hand prüfen",
          ...manual.map(({ giverId, programs, nextCheckOn }) => {
            // The address itself would become a link out of the app in most mail programs.
            const name = names.get(giverId ?? "") ?? programs[0]?.name ?? "Ohne Fördergeber";
            return `${text(name)} · geplant für ${date(nextCheckOn)} · ${url}/suche`;
          }),
        ].join("\n")
      : "",
    unreadable ? `Nicht prüfbare Quellen: ${unreadable} · ${url}/suche` : "",
    missing ? runLine(missing.day, url) : "",
  ].filter(Boolean);
  return { sections, marks: changes.map(changeMark) };
};

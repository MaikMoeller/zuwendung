import type { ReportContent } from "@zuwendung/foerderung";
import type { z } from "zod";
import type { Db } from "../db/open.ts";
import { report } from "../db/report-schema.ts";
import { inDelivery } from "../dispatch/attempts.ts";
import { contentEdits } from "../dispatch/content.ts";
import { write } from "../payments/common.ts";
import { log } from "../protocol.ts";
import type * as input from "./input.ts";
import { latestReport } from "./read.ts";
import { type ReportDraft, readReport } from "./source.ts";

type Failure = { error: "not_found" | "invalid_input" };
type EditReport = (draft: ReportDraft) => ReportContent | Failure;

/** A report is addressed by the id of its obligation. */
const writeReport =
  (db: Db, now: () => number) =>
  (actorId: string, id: string, version: number, edit: EditReport, accessName?: string) =>
    write(db, actorId, (tx, actor) => {
      const current = readReport(tx, id);
      if (!current) return { error: "not_found" as const };
      if (current.version !== version) return { error: "stale_version" as const };
      if (current.obligation.fulfilledAt !== null || inDelivery(latestReport(tx, id)))
        return { error: "locked" as const };
      const content = edit(current);
      if ("error" in content) return content;
      if (JSON.stringify(content) === JSON.stringify(current.content))
        return { version, approvalRevoked: false };
      const next = { content, version: version + 1, approvalId: null };
      tx.insert(report)
        .values({ ...next, obligationId: id })
        .onConflictDoUpdate({ target: report.obligationId, set: next })
        .run();
      log(tx, actor, now(), "bericht_updated", current.akte.id, {
        title: current.obligation.title,
        fieldsChanged: true,
        ...(accessName && { accessName }),
      });
      return { version: next.version, approvalRevoked: current.approvalId !== null };
    });

export const reportEdits = (db: Db, now: () => number) => {
  const save = writeReport(db, now);
  return contentEdits((actorId, id, version, edit, accessName) =>
    save(actorId, id, version, ({ content }) => edit(content), accessName),
  );
};

export const reportSettings = (db: Db, now: () => number) => {
  const save = writeReport(db, now);
  return {
    setPeriod: (
      actorId: string,
      id: string,
      { version, from, to }: z.infer<typeof input.setPeriod>,
    ) => save(actorId, id, version, ({ content }) => ({ ...content, period: { from, to } })),
    /** Only a person explains a deviation, and only one that exists right now. */
    explain: (actorId: string, id: string, { version, key, text }: z.infer<typeof input.explain>) =>
      save(actorId, id, version, ({ content, contained }) => {
        if (text && !contained.deviations.some((deviation) => deviation.key === key))
          return { error: "not_found" };
        const others = content.explanations.filter((entry) => entry.key !== key);
        return { ...content, explanations: text ? [...others, { key, text }] : others };
      }),
  };
};

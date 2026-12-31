import { eq, sql } from "drizzle-orm";
import { grantNotice } from "../db/deadline-schema.ts";
import type { Db } from "../db/open.ts";
import { akte } from "../db/schema.ts";
import { findActor, log } from "../protocol.ts";
import { withRevocation } from "../reports/stale.ts";

export const canReadNotice = (status: string) =>
  status === "bewilligt" || status === "abgeschlossen";
type ReadDb = Pick<Db, "select">;
type Fields = Pick<
  typeof grantNotice.$inferSelect,
  | "grantedCents"
  | "date"
  | "reference"
  | "periodFrom"
  | "periodTo"
  | "fileName"
  | "fileType"
  | "fileContent"
>;

export const readNotice = (db: ReadDb, id: string) => {
  const row = db
    .select({
      version: grantNotice.version,
      grantedCents: grantNotice.grantedCents,
      date: grantNotice.date,
      reference: grantNotice.reference,
      periodFrom: grantNotice.periodFrom,
      periodTo: grantNotice.periodTo,
      fileName: grantNotice.fileName,
      fileType: grantNotice.fileType,
      size: sql<number | null>`length(${grantNotice.fileContent})`,
    })
    .from(grantNotice)
    .where(eq(grantNotice.akteId, id))
    .get();
  if (!row)
    return {
      version: 0,
      grantedCents: null,
      date: null,
      reference: null,
      periodFrom: null,
      periodTo: null,
      file: null,
    };
  const { fileName, fileType, size, ...fields } = row;
  return {
    ...fields,
    file: fileName && fileType && size !== null ? { name: fileName, type: fileType, size } : null,
  };
};

export const noticeFile = (db: ReadDb, id: string) => {
  const row = db
    .select({
      status: akte.status,
      name: grantNotice.fileName,
      type: grantNotice.fileType,
      content: grantNotice.fileContent,
    })
    .from(akte)
    .innerJoin(grantNotice, eq(grantNotice.akteId, akte.id))
    .where(eq(akte.id, id))
    .get();
  return row && canReadNotice(row.status) && row.name && row.type && row.content
    ? { name: row.name, type: row.type, content: row.content }
    : null;
};

export const writeNotice =
  (db: Db, now: () => number) =>
  (actorId: string, akteId: string, version: number, fields: Partial<Fields>) =>
    db.transaction(
      (tx) => {
        const actor = findActor(tx, actorId);
        if (!actor) return { error: "unauthorized" as const };
        const row = tx.select({ status: akte.status }).from(akte).where(eq(akte.id, akteId)).get();
        if (!row) return { error: "not_found" as const };
        if (!canReadNotice(row.status)) return { error: "locked" as const };
        const current = readNotice(tx, akteId);
        if (current.version !== version) return { error: "stale_version" as const };
        if (fields.fileName === null && !current.file) return { notice: current };
        const changes = { ...fields, version: version + 1 };
        tx.insert(grantNotice)
          .values({ akteId, ...changes })
          .onConflictDoUpdate({ target: grantNotice.akteId, set: changes })
          .run();
        log(tx, actor, now(), "bescheid_updated", akteId);
        return withRevocation(tx, { notice: readNotice(tx, akteId) });
      },
      { behavior: "immediate" },
    );

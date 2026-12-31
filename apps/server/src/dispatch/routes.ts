import type { Context, Hono } from "hono";
import type { z } from "zod";
import { type ApiEnv, data } from "../api-input.ts";
import * as input from "../application/input.ts";
import type { Mailer } from "../application/mail.ts";
import type { Db } from "../db/open.ts";
import { approvalService, snapshotInfo, snapshotPayload } from "./approval.ts";
import type { contentEdits } from "./content.ts";
import type { Payload, Subject } from "./subject.ts";
import { submissionService } from "./submit.ts";

const statuses = {
  unauthorized: 401,
  not_found: 404,
  stale_version: 409,
  locked: 409,
  invalid_input: 400,
  attachments_too_large: 400,
  stale_preview: 409,
  open_points: 409,
  approval_required: 409,
  mail_disabled: 503,
} as const;
type Failure = { error: keyof typeof statuses };
export const respond = (c: Context<ApiEnv>, result: Failure | object, status: 200 | 201 = 200) =>
  "error" in result ? c.json(result, statuses[(result as Failure).error]) : c.json(result, status);
export const invalid = (c: Context<ApiEnv>) => c.json({ error: "invalid_input" }, 400);
export const handle =
  <T>(
    schema: z.ZodType<T>,
    action: (c: Context<ApiEnv>, value: T) => object | Promise<object>,
    status: 200 | 201 = 200,
  ) =>
  async (c: Context<ApiEnv>) => {
    const value = await data(c, schema);
    return value ? respond(c, await action(c, value), status) : invalid(c);
  };
export const actor = (c: Context<ApiEnv>) => c.get("actor");

export const download = (
  c: Context<ApiEnv>,
  file?: { name: string; type: string; content: Buffer } | null,
) => {
  if (!file) return c.json({ error: "not_found" }, 404);
  const filename = encodeURIComponent(file.name.toWellFormed()).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return c.body(new Uint8Array(file.content), 200, {
    "Content-Type": file.type,
    "Content-Disposition": `attachment; filename*=UTF-8''${filename}`,
    "X-Content-Type-Options": "nosniff",
  });
};

type Id = (c: Context<ApiEnv>) => string;

export const contentRoutes = (
  api: Hono<ApiEnv>,
  prefix: string,
  id: Id,
  edits: ReturnType<typeof contentEdits<object>>,
) => {
  api.put(
    `${prefix}/weg`,
    handle(input.setWay, (c, value) => edits.setWay(actor(c), id(c), value)),
  );
  api.put(
    `${prefix}/texte`,
    handle(input.writeText, (c, value) => edits.writeText(actor(c), id(c), value)),
  );
  api.delete(
    `${prefix}/texte/:textId`,
    handle(input.withVersion, (c, value) =>
      edits.removeText(actor(c), id(c), value.version, c.req.param("textId") ?? ""),
    ),
  );
  api.put(
    `${prefix}/anschreiben`,
    handle(input.writeCover, (c, value) => edits.writeCover(actor(c), id(c), value)),
  );
  api.post(
    `${prefix}/fragen`,
    handle(input.askQuestion, (c, value) => edits.askQuestion(actor(c), id(c), value)),
  );
  api.put(
    `${prefix}/fragen/:questionId`,
    handle(input.resolveQuestion, (c, value) =>
      edits.resolveQuestion(actor(c), id(c), c.req.param("questionId") ?? "", value),
    ),
  );
};

/** Preview, approval and dispatch. Only a signed-in person reaches these, never a token. */
export const dispatchRoutes = <
  Draft extends { approvalId: string | null },
  V extends Payload["view"],
>(
  api: Hono<ApiEnv>,
  prefix: string,
  id: Id,
  subject: Subject<Draft, V>,
  db: Db,
  now: () => number,
  mailer?: Mailer,
) => {
  const previews = approvalService(subject, db, now, mailer);
  const submissions = submissionService(subject, db, now, mailer);
  const pdfFile = (content?: Buffer | null) =>
    content && { name: subject.pdfName, type: "application/pdf", content };
  api.get(`${prefix}/vorschau`, async (c) => {
    const result = await previews.read(id(c));
    return respond(c, result?.view ?? { error: "not_found" });
  });
  api.get(`${prefix}/vorschau/pdf`, async (c) => {
    const result = await previews.read(id(c));
    if (result && c.req.query("checksum") !== result.view.checksum)
      return respond(c, { error: "stale_preview" });
    return download(c, pdfFile(result?.pdf));
  });
  api.post(
    `${prefix}/freigabe`,
    handle(input.checksum, (c, value) => previews.approve(actor(c), id(c), value.checksum)),
  );
  api.delete(
    `${prefix}/freigabe`,
    handle(input.checksum, (c, value) => previews.revoke(actor(c), id(c), value.checksum)),
  );
  api.post(
    `${prefix}/versand`,
    handle(input.sendConfirmation, (c, value) => submissions.send(actor(c), id(c), value.checksum)),
  );
  api.post(
    `${prefix}/versand/klaerung`,
    handle(input.resolveSubmission, (c, value) => submissions.resolve(actor(c), id(c), value)),
  );
  api.post(
    `${prefix}/einreichen`,
    handle(input.submitPackage, (c, value) => submissions.submit(actor(c), id(c), value)),
  );

  api.get(`${prefix}/paket`, (c) => {
    const snapshot = previews.packet(id(c));
    return respond(
      c,
      snapshot
        ? { ...snapshotPayload(snapshot).view, approval: snapshotInfo(snapshot) }
        : { error: "not_found" },
    );
  });
  api.get(`${prefix}/paket/pdf`, (c) => {
    const snapshot = previews.packet(id(c));
    if (snapshot && c.req.query("checksum") !== snapshot.checksum)
      return respond(c, { error: "stale_preview" });
    return download(c, pdfFile(snapshot?.pdf));
  });
  api.get(`${prefix}/paket/dateien/:fileId`, (c) => {
    const snapshot = previews.packet(id(c));
    if (!snapshot) return download(c);
    if (c.req.query("checksum") !== snapshot.checksum)
      return respond(c, { error: "stale_preview" });
    const payload = snapshotPayload(snapshot);
    const file = payload.view.files.find((entry) => entry.id === c.req.param("fileId"));
    return download(
      c,
      file && { ...file, content: Buffer.from(payload.contents[file.id] ?? "", "base64") },
    );
  });
};

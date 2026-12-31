import { maxCsvBytes, maxFileBytes } from "@zuwendung/foerderung";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { type ApiEnv, data } from "../api-input.ts";
import type { Db } from "../db/open.ts";
import { version } from "../funding-input.ts";
import { documents, draftService, readDraft } from "./draft.ts";
import { inspectFile } from "./file.ts";
import * as input from "./input.ts";
import type { Mailer } from "./mail.ts";
import { previewService, publicDraft, publicPacket, snapshotPayload } from "./preview.ts";
import { submissionService } from "./submit.ts";

export const maxUploadBody = maxFileBytes + 65_536;
export const maxReceiptUploadBody = maxFileBytes * 2 + 256 * 1024;
export const applicationBodyLimit = (method: string, path: string) => {
  if (method === "POST" && /^\/api\/zahlungen\/import(?:\/vorschau)?\/?$/.test(path))
    return maxCsvBytes * 2 + 256 * 1024;
  if (method === "POST" && /^\/api\/zahlungen\/belege\/?$/.test(path)) return maxReceiptUploadBody;
  if (method === "PUT" && /^\/api\/akten\/[^/]+\/kostenplan\/?$/.test(path)) return 256 * 1024;
  if (
    method === "POST" &&
    (/^\/api\/akten\/[^/]+\/(?:antrag\/dateien|bescheid\/datei)\/?$/.test(path) ||
      /^\/api\/vereinsunterlagen\/?$/.test(path))
  )
    return maxUploadBody;
  if (method === "PUT" && /^\/api\/akten\/[^/]+\/antrag\/texte\/?$/.test(path)) return 320 * 1024;
  if (method === "PUT" && /^\/api\/akten\/[^/]+\/antrag\/(?:weg|anschreiben)\/?$/.test(path))
    return 80 * 1024;
  if (method === "PUT" && /^\/api\/akten\/[^/]+\/antrag\/kostenplan\/?$/.test(path))
    return 256 * 1024;
  return 16_384;
};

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
const respond = (c: Context<ApiEnv>, result: Failure | object, status: 200 | 201 = 200) =>
  "error" in result ? c.json(result, statuses[(result as Failure).error]) : c.json(result, status);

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

export const uploadForm = (c: Context<ApiEnv>) =>
  c.req.header("content-type")?.toLowerCase().startsWith("multipart/form-data;")
    ? c.req.raw.formData().catch(() => null)
    : null;

export const uploadedFile = async (file: FormDataEntryValue | null | undefined) => {
  if (!(file instanceof File) || file.size < 1 || file.size > maxFileBytes) return null;
  return inspectFile(file.name, Buffer.from(await file.arrayBuffer()));
};

export const upload = async (c: Context<ApiEnv>) => {
  const form = await uploadForm(c);
  const file = await uploadedFile(form?.get("file"));
  return file && form ? { file, form } : null;
};

const prefix = "/akten/:id/antrag";
const invalid = (c: Context<ApiEnv>) => c.json({ error: "invalid_input" }, 400);

const handle =
  <T>(schema: z.ZodType<T>, action: (c: Context<ApiEnv>, value: T) => object | Promise<object>) =>
  async (c: Context<ApiEnv>) => {
    const value = await data(c, schema);
    return value ? respond(c, await action(c, value)) : invalid(c);
  };
const id = (c: Context<ApiEnv>) => c.req.param("id") ?? "";
const actor = (c: Context<ApiEnv>) => c.get("actor");

const draftRoutes = (
  api: Hono<ApiEnv>,
  db: Db,
  now: () => number,
  drafts: ReturnType<typeof draftService>,
  mailer?: Mailer,
) => {
  api.get(prefix, (c) => {
    const result = publicDraft(db, id(c), now(), mailer?.from ?? null);
    return respond(c, "error" in result ? result : { ...result, mailEnabled: Boolean(mailer) });
  });
  api.put(
    `${prefix}/weg`,
    handle(input.setWay, (c, value) => drafts.setWay(actor(c), id(c), value)),
  );
  api.put(
    `${prefix}/texte`,
    handle(input.writeText, (c, value) => drafts.writeText(actor(c), id(c), value)),
  );
  api.delete(
    `${prefix}/texte/:textId`,
    handle(input.withVersion, (c, value) =>
      drafts.removeText(actor(c), id(c), value.version, c.req.param("textId") ?? ""),
    ),
  );
  api.put(
    `${prefix}/anschreiben`,
    handle(input.writeCover, (c, value) => drafts.writeCover(actor(c), id(c), value)),
  );
  api.put(
    `${prefix}/kostenplan`,
    handle(input.writeCosts, (c, value) => drafts.writeCosts(actor(c), id(c), value)),
  );
  api.put(
    `${prefix}/kostenplan/bestaetigung`,
    handle(input.waiveCosts, (c, value) => drafts.waiveCosts(actor(c), id(c), value)),
  );
  api.post(
    `${prefix}/fragen`,
    handle(input.askQuestion, (c, value) => drafts.askQuestion(actor(c), id(c), value)),
  );
  api.put(
    `${prefix}/fragen/:questionId`,
    handle(input.resolveQuestion, (c, value) =>
      drafts.resolveQuestion(actor(c), id(c), c.req.param("questionId") ?? "", value),
    ),
  );
};

const fileRoutes = (api: Hono<ApiEnv>, db: Db, drafts: ReturnType<typeof draftService>) => {
  const library = documents(db);
  api.post(`${prefix}/dateien`, async (c) => {
    const received = await upload(c);
    const parsed = version.safeParse(Number(received?.form.get("version")));
    return received && parsed.success
      ? respond(c, drafts.upload(actor(c), id(c), parsed.data, received.file), 201)
      : invalid(c);
  });
  api.post(
    `${prefix}/unterlagen`,
    handle(input.selectDocument, (c, value) => drafts.selectDocument(actor(c), id(c), value)),
  );
  api.get(`${prefix}/dateien/:fileId`, (c) =>
    download(
      c,
      readDraft(db, id(c))?.files.find((file) => file.id === c.req.param("fileId")),
    ),
  );
  api.delete(
    `${prefix}/dateien/:fileId`,
    handle(input.withVersion, (c, value) =>
      drafts.removeFile(actor(c), id(c), value.version, c.req.param("fileId") ?? ""),
    ),
  );

  api.get("/vereinsunterlagen", (c) => c.json({ files: library.list() }));
  api.post("/vereinsunterlagen", async (c) => {
    const received = await upload(c);
    const parsed = input.expiry.safeParse(received?.form.get("validUntil") || null);
    return received && parsed.success
      ? respond(c, library.upload(received.file, parsed.data), 201)
      : invalid(c);
  });
  api.get("/vereinsunterlagen/:fileId", (c) => download(c, library.get(c.req.param("fileId"))));
  api.put(
    "/vereinsunterlagen/:fileId",
    handle(z.strictObject({ validUntil: input.expiry }), (c, value) =>
      library.update(c.req.param("fileId") ?? "", value.validUntil),
    ),
  );
  api.delete("/vereinsunterlagen/:fileId", (c) =>
    respond(c, library.remove(c.req.param("fileId"))),
  );
};

const approvalRoutes = (api: Hono<ApiEnv>, db: Db, now: () => number, mailer?: Mailer) => {
  const previews = previewService(db, now, mailer);
  const submissions = submissionService(db, now, mailer);
  api.get(`${prefix}/vorschau`, async (c) => {
    const result = await previews.read(id(c));
    return respond(c, result?.view ?? { error: "not_found" });
  });
  api.get(`${prefix}/vorschau/pdf`, async (c) => {
    const result = await previews.read(id(c));
    if (result && c.req.query("checksum") !== result.view.checksum)
      return respond(c, { error: "stale_preview" });
    return download(
      c,
      result?.pdf && { name: "Antrag.pdf", type: "application/pdf", content: result.pdf },
    );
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
    return respond(c, snapshot ? publicPacket(snapshot) : { error: "not_found" });
  });
  api.get(`${prefix}/paket/pdf`, (c) => {
    const snapshot = previews.packet(id(c));
    if (snapshot && c.req.query("checksum") !== snapshot.checksum)
      return respond(c, { error: "stale_preview" });
    return download(
      c,
      snapshot?.pdf && { name: "Antrag.pdf", type: "application/pdf", content: snapshot.pdf },
    );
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

export const applicationApi = (db: Db, now: () => number, mailer?: Mailer) => {
  const api = new Hono<ApiEnv>();
  const drafts = draftService(db, now);
  draftRoutes(api, db, now, drafts, mailer);
  fileRoutes(api, db, drafts);
  approvalRoutes(api, db, now, mailer);
  return api;
};

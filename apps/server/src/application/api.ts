import { maxCsvBytes, maxFileBytes } from "@zuwendung/foerderung";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { ApiEnv } from "../api-input.ts";
import type { Db } from "../db/open.ts";
import {
  actor,
  contentRoutes,
  dispatchRoutes,
  download,
  handle,
  invalid,
  respond,
} from "../dispatch/routes.ts";
import { version } from "../funding-input.ts";
import { maxLogoBytes } from "../logo/svg.ts";
import { documents, draftService, readDraft } from "./draft.ts";
import { inspectFile } from "./file.ts";
import * as input from "./input.ts";
import type { Mailer } from "./mail.ts";
import { applicationSubject, publicDraft, watchApplications } from "./preview.ts";

export const maxUploadBody = maxFileBytes + 65_536;
export const maxReceiptUploadBody = maxFileBytes * 2 + 256 * 1024;
/** A character from a form takes up to three bytes, the field lengths count characters. */
const longTexts = [
  // Contacts alone can hold 440,000 characters.
  { size: 2 * 1024 * 1024, path: /^\/api\/foerdergeber\/[^/]+\/?$/ },
  // A stored address is percent-encoded and comes back that way.
  { size: 32 * 1024, path: /^\/api\/suche\/quellen(?:\/[^/]+)?\/?$/ },
  { size: 80 * 1024, path: /^\/api\/ideen(?:\/[^/]+)?\/?$/ },
  {
    size: 32 * 1024,
    path: /^\/api\/(?:treffer\/[^/]+\/(?:eckdaten|programmpflichten(?:\/[^/]+)?)|akten\/[^/]+\/erwartete-pflichten\/[^/]+\/uebernehmen)\/?$/,
  },
];

export const applicationBodyLimit = (method: string, path: string) => {
  const long = longTexts.find((entry) => entry.path.test(path));
  if (long && ["POST", "PUT"].includes(method)) return long.size;
  if (method === "POST" && /^\/api\/zahlungen\/import(?:\/vorschau)?\/?$/.test(path))
    return maxCsvBytes * 2 + 256 * 1024;
  // Some room for the form around the file, whose own size is checked before it is read.
  if (method === "PUT" && /^\/api\/profil\/logo\/?$/.test(path)) return maxLogoBytes + 4096;
  if (method === "POST" && /^\/api\/zahlungen\/belege\/?$/.test(path)) return maxReceiptUploadBody;
  if (method === "PUT" && /^\/api\/akten\/[^/]+\/kostenplan\/?$/.test(path)) return 256 * 1024;
  if (
    method === "POST" &&
    (/^\/api\/akten\/[^/]+\/(?:antrag\/dateien|bescheid\/datei)\/?$/.test(path) ||
      /^\/api\/vereinsunterlagen\/?$/.test(path))
  )
    return maxUploadBody;
  if (
    method === "PUT" &&
    /^\/api\/akten\/[^/]+\/(?:antrag|pflichten\/[^/]+\/bericht)\/texte\/?$/.test(path)
  )
    return 320 * 1024;
  if (
    method === "PUT" &&
    /^\/api\/akten\/[^/]+\/(?:antrag|pflichten\/[^/]+\/bericht)\/(?:weg|anschreiben)\/?$/.test(path)
  )
    return 80 * 1024;
  if (
    ["POST", "PUT"].includes(method) &&
    /^\/api\/akten\/[^/]+\/pflichten(?:\/[^/]+)?\/?$/.test(path)
  )
    return 80 * 1024;
  if (method === "PUT" && /^\/api\/akten\/[^/]+\/antrag\/kostenplan\/?$/.test(path))
    return 256 * 1024;
  return 16_384;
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
const id = (c: Context<ApiEnv>) => c.req.param("id") ?? "";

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
  contentRoutes(api, prefix, id, drafts);
  api.put(
    `${prefix}/kostenplan`,
    handle(input.writeCosts, (c, value) => drafts.writeCosts(actor(c), id(c), value)),
  );
  api.put(
    `${prefix}/kostenplan/bestaetigung`,
    handle(input.waiveCosts, (c, value) => drafts.waiveCosts(actor(c), id(c), value)),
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

export const applicationApi = (db: Db, now: () => number, mailer?: Mailer) => {
  const api = new Hono<ApiEnv>();
  const drafts = draftService(db, now);
  draftRoutes(api, db, now, drafts, mailer);
  fileRoutes(api, db, drafts);
  watchApplications(db);
  dispatchRoutes(api, prefix, id, applicationSubject, db, now, mailer);
  return api;
};

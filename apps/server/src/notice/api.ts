import { Hono } from "hono";
import type { ApiEnv } from "../api-input.ts";
import { upload } from "../application/api.ts";
import type { Db } from "../db/open.ts";
import { actor, caseId, handle, invalid, respond } from "../deadlines/api.ts";
import { download } from "../dispatch/routes.ts";
import { noticeFields, noticeFileVersion, uploadVersion } from "./input.ts";
import { noticeFile, writeNotice } from "./service.ts";

const prefix = "/akten/:id/bescheid";
export const noticeApi = (db: Db, now: () => number) => {
  const api = new Hono<ApiEnv>();
  const write = writeNotice(db, now);
  api.put(
    prefix,
    handle(noticeFields, (c, { version, ...fields }) =>
      write(actor(c), caseId(c), version, fields),
    ),
  );
  api.get(`${prefix}/datei`, (c) => download(c, noticeFile(db, caseId(c))));
  api.post(`${prefix}/datei`, async (c) => {
    const result = await upload(c);
    const version = uploadVersion.safeParse(result?.form.get("version"));
    if (!result || !version.success) return invalid(c);
    const { name, type, content } = result.file;
    return respond(
      c,
      write(actor(c), caseId(c), version.data, {
        fileName: name,
        fileType: type,
        fileContent: content,
      }),
      201,
    );
  });
  api.delete(
    `${prefix}/datei`,
    handle(noticeFileVersion, (c, { version }) =>
      write(actor(c), caseId(c), version, { fileName: null, fileType: null, fileContent: null }),
    ),
  );
  return api;
};

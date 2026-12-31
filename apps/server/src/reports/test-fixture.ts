import { crc32 } from "node:zlib";
import type { Way } from "@zuwendung/foerderung";
import type { Mailer } from "../application/mail.ts";
import { funding, match, png } from "../application/test-fixture.ts";
import { sha256 } from "../payments/receipts.ts";
import { booking, csv, fixture } from "../payments/test-fixture.ts";

export const duty = {
  kind: "verwendungsnachweis",
  title: "Nachweis Testwiese",
  due: "2027-03-31",
  source: "Bescheid, Seite 2",
  requirements: "Sachbericht und Zahlen",
  includeReceipts: true,
};
export const notice = {
  version: 0,
  grantedCents: 10_000,
  date: "2026-01-15",
  reference: "TW-1",
  periodFrom: "2026-01-01",
  periodTo: "2026-12-31",
};
const uint32 = (value: number) => {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(value);
  return bytes;
};
/** The test image with a comment before its end chunk: another valid file of any size. */
export const pngWith = (comment: Buffer) => {
  const chunk = Buffer.concat([Buffer.from("tEXtComment\0", "latin1"), comment]);
  return Buffer.concat([
    png.subarray(0, -12),
    uint32(chunk.length - 4),
    chunk,
    uint32(crc32(chunk)),
    png.subarray(-12),
  ]);
};
export const otherPng = pngWith(Buffer.from("other"));

export const reportFixture = async (mailer?: Mailer) => {
  const f = await fixture(mailer);
  const addDuty = async (fields: object = {}, akte = "a") => {
    const { obligation } = await match(
      await f.api(`/akten/${akte}/pflichten`, "POST", { ...duty, ...fields }),
      201,
    );
    return { ...obligation, path: `/akten/${akte}/pflichten/${obligation.id}` };
  };
  const attach = (paymentId: string, bytes: Buffer, name = "Kassenbon.png") =>
    f.form("/zahlungen/belege", {
      file: new File([new Uint8Array(bytes)], name),
      links: JSON.stringify([{ sha256: sha256(bytes), paymentId }]),
    });
  const report = (path: string) => {
    const request = (suffix = "", method = "GET", data?: object) =>
      f.api(`${path}/bericht${suffix}`, method, data);
    const read = async () => match(await request());
    const edit = async (suffix: string, method: string, data: object) =>
      match(await request(suffix, method, { version: (await read()).version, ...data }));
    const view = async () => match(await request("/vorschau"));
    const approve = async () => {
      const current = await view();
      await match(await request("/freigabe", "POST", { checksum: current.checksum }));
      return current;
    };
    return { path, request, read, edit, view, approve };
  };
  /** One confirmed expense with a receipt and funding from an invented funder. */
  const prepare = async (way: Way, fields: object = {}) => {
    const created = await addDuty(fields);
    await match(await f.api("/akten/a", "PUT", { ...funding, notes: "", version: 1 }));
    await match(await f.api("/akten/a/bescheid", "PUT", notice));
    const rows = csv(booking(1, "-80,00"), booking(2, "90,00", "Geheime Geberin"));
    await f.ingest(rows, { income: [{ number: "2", role: "foerderung", akteId: "a" }] });
    const [expense] = await f.expenses();
    const itemId = await f.plan("a");
    const allocation = await f.propose("a", expense.id, itemId, 8000, 6000);
    await match(await f.api(`${allocation}/bestaetigung`, "PUT", { version: 1 }));
    await match(await attach(expense.id, png), 201);
    const r = report(created.path);
    await r.edit("/weg", "PUT", { way });
    await r.edit("/texte", "PUT", {
      heading: "Sachbericht",
      instruction: "",
      text: "Die Wiese blüht.",
      limit: null,
    });
    return { ...r, id: created.id as string, expenseId: expense.id as string, itemId, allocation };
  };
  return { ...f, addDuty, attach, report, prepare };
};

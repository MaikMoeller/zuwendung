import { expect, it } from "vitest";
import { configured } from "./mcp-test-fixture.ts";

const marker = "GEHEIM-NACHWEIS";

const prepare = async () => {
  const f = await configured();
  const add = (id: string, name: string, content: string) =>
    f.sqlite.run(
      `INSERT INTO application_file (id, name, type, content) VALUES (?, ?, 'application/pdf', x'${content}')`,
      [id, name],
    );
  add("proof", `${marker}.pdf`, "0101");
  // The same file under another name in the library is the same proof.
  add("twin", `${marker}-kopie.pdf`, "0101");
  add("plain", "Satzung.pdf", "0202");
  expect((await f.api("/profil/nachweise/proof", "PUT")).status).toBe(200);
  const akte = await f.makeCase();
  const { token } = await f.issue("schreiben");
  const call = async (name: string, args: object = {}) =>
    (await f.tool(token, name, { id: akte, ...args })).structuredContent;
  return { ...f, akte, call };
};

const clean = (answer: unknown) => {
  for (const secret of [marker, "proof", "twin"])
    expect(JSON.stringify(answer)).not.toContain(secret);
};

it("treats a proof of charitable status like an unknown document", async () => {
  const f = await prepare();
  const read = await f.call("antrag_lesen");
  clean(read);
  expect(Object.keys(read.documents)).toEqual(["plain"]);
  const select = (documentId: string) =>
    f.call("antrag_unterlage_anhaengen", { version: read.version, documentId });
  const unknown = await select("unknown");
  expect(unknown).toMatchObject({ error: "not_found" });
  for (const documentId of ["proof", "twin"]) expect(await select(documentId)).toEqual(unknown);
  expect((await f.call("antrag_lesen")).files).toEqual([]);
});

it("hides a proof a person has attached to the case, also in the portal packet", async () => {
  const f = await prepare();
  const attach = async (version: number, documentId: string) =>
    (await f.api(`/akten/${f.akte}/antrag/unterlagen`, "POST", { version, documentId })).json();
  const first = await attach(1, "proof");
  const second = await attach(first.version, "plain");
  const text = { heading: "Ziel", instruction: "", text: "Text", limit: null };
  const written = await (
    await f.api(`/akten/${f.akte}/antrag/texte`, "PUT", { version: second.version, ...text })
  ).json();
  const waived = await (
    await f.api(`/akten/${f.akte}/antrag/kostenplan/bestaetigung`, "PUT", {
      version: written.version,
      waived: true,
    })
  ).json();
  const way = { version: waived.version, way: { kind: "portal", url: "https://example.invalid" } };
  expect((await f.api(`/akten/${f.akte}/antrag/weg`, "PUT", way)).status).toBe(200);

  // In the app everything stays usable.
  const draft = await (await f.api(`/akten/${f.akte}/antrag`)).json();
  expect(draft.files).toHaveLength(2);

  const read = await f.call("antrag_lesen");
  clean(read);
  expect(read.files).toMatchObject([{ name: "Satzung.pdf" }]);
  const preview = await (await f.api(`/akten/${f.akte}/antrag/vorschau`)).json();
  const approval = { checksum: preview.checksum };
  const approved = await f.api(`/akten/${f.akte}/antrag/freigabe`, "POST", approval);
  expect(approved.status).toBe(200);
  const packet = await f.call("portalpaket_lesen");
  clean(packet);
  expect(packet.files).toEqual([{ name: "Satzung.pdf", type: "application/pdf", size: 1 }]);
});

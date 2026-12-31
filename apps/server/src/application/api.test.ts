import { expect, it } from "vitest";
import {
  costs,
  email,
  funding,
  match,
  png,
  portal,
  setupApplication,
  timestamp,
} from "./test-fixture.ts";

it("blocks all open points, rejects a stale preview and requires a human to waive costs", async () => {
  const f = await setupApplication();
  using _db = f.sqlite;
  const a = await f.makeCase();
  const blocked = async (...codes: string[]) => {
    const view = await a.view();
    expect(view.openPoints.map((point: { code: string }) => point.code)).toEqual(codes);
    const result = await match(
      await a.request("/freigabe", "POST", { checksum: view.checksum }),
      409,
    );
    expect(result.error).toBe("open_points");
    return view;
  };
  const first = await blocked("way_missing", "text_missing", "cost_missing");
  await match(await a.request("/weg", "PUT", { version: 1, way: { ...email, recipient: "" } }));
  await blocked("way_incomplete", "text_missing", "cost_missing");
  await match(
    await a.request("/texte", "PUT", {
      version: 2,
      heading: "Test",
      instruction: "",
      text: "",
      limit: 1,
    }),
  );
  const withText = await blocked("way_incomplete", "text_empty", "cost_missing");
  await match(
    await a.request("/texte", "PUT", {
      version: 3,
      textId: withText.texts[0].id,
      heading: "Test",
      instruction: "",
      text: "ä🦊",
      limit: 1,
    }),
  );
  await match(await a.request("/fragen", "POST", { version: 4, question: "Test?" }));
  await match(await a.request("/kostenplan", "PUT", { version: 5, items: costs.slice(0, 1) }));
  await blocked(
    "way_incomplete",
    "text_too_long",
    "question_open",
    "cost_unbalanced",
    "pdf_unsupported",
  );
  const stale = await match(
    await a.request("/freigabe", "POST", { checksum: first.checksum }),
    409,
  );
  expect(stale.error).toBe("stale_preview");
  const waiver = await match(
    await a.request("/kostenplan/bestaetigung", "PUT", { version: 6, waived: true }),
    400,
  );
  expect(waiver.error).toBe("invalid_input");
});

it("copies library documents, validates uploads, serves attachments and preserves a submitted portal packet", async () => {
  const f = await setupApplication();
  using _db = f.sqlite;
  const a = await f.makeCase();
  await a.prepare();
  const documents = "/vereinsunterlagen";
  expect((await f.form(documents, "falsch.jpg", png)).status).toBe(400);
  expect((await f.form(documents, "..\\Test.png", png)).status).toBe(400);
  expect((await f.form(documents, "Test\nBild.png", png)).status).toBe(400);
  expect((await f.form(documents, "gross.png", Buffer.alloc(10_000_001))).status).toBe(400);
  expect((await f.form(documents, "Test.png", png, {}, "https://example.invalid")).status).toBe(
    403,
  );
  const { file } = await match(
    await f.form(documents, "Prüfung.png", png, { validUntil: "2026-12-30" }),
    201,
  );
  await match(await a.request("/unterlagen", "POST", { version: 4, documentId: file.id }));
  await match(await f.api(`${documents}/${file.id}`, "DELETE"));

  const view = await a.approve();
  expect(view.pdf).toBeNull();
  expect(await match(await a.request())).toMatchObject({ hints: [{ code: "document_expired" }] });
  const result = await match(await a.request("/paket"));
  const filePath = `${a.path}/paket/dateien/${result.files[0].id}?checksum=${view.checksum}`;
  expect((await f.app.request(`/api${filePath}`)).status).toBe(401);
  const download = await f.api(filePath);
  expect(download.headers.get("content-disposition")).toBe(
    "attachment; filename*=UTF-8''Pr%C3%BCfung.png",
  );
  expect(download.headers.get("x-content-type-options")).toBe("nosniff");
  expect(Buffer.from(await download.arrayBuffer()).equals(png)).toBe(true);
  await match(
    await a.request("/einreichen", "POST", { submittedAt: timestamp + 1, checksum: view.checksum }),
    400,
  );
  await match(
    await a.request("/einreichen", "POST", {
      submittedAt: timestamp,
      checksum: view.checksum,
      reference: "TEST-1",
    }),
  );
  expect(await match(await a.request("/paket"))).toEqual(result);
  expect(await match(await a.request())).toMatchObject({
    status: "eingereicht",
    submission: { way: "portal", reference: "TEST-1" },
  });
  await match(await f.api(`/akten/${a.id}/status`, "POST", { version: 2, status: "bewilligt" }));
  await match(
    await f.api(`/akten/${a.id}/status`, "POST", { version: 3, status: "abgeschlossen" }),
  );
});

it.each(["text", "way", "cost", "question", "file", "name", "giver"])(
  "revokes approval when %s changes",
  async (field) => {
    const f = await setupApplication();
    using _db = f.sqlite;
    const a = await f.makeCase();
    await a.prepare();
    const view = await a.approve();
    const act = {
      text: () =>
        a.request("/texte", "PUT", {
          version: 4,
          textId: view.texts[0].id,
          heading: "Neu",
          instruction: "",
          text: "Test",
          limit: null,
        }),
      way: () =>
        a.request("/weg", "PUT", {
          version: 4,
          way: { ...portal, url: "https://example.invalid/neu" },
        }),
      cost: () => a.request("/kostenplan", "PUT", { version: 4, items: costs.slice(0, 1) }),
      question: () => a.request("/fragen", "POST", { version: 4, question: "Test?" }),
      file: () => f.form(`${a.path}/dateien`, "Test.png", png, { version: "4" }),
      name: () =>
        f.api(`/akten/${a.id}`, "PUT", { ...funding, name: "Neuer Fonds", version: 1, notes: "" }),
      giver: () =>
        f.api(`/akten/${a.id}`, "PUT", {
          ...funding,
          giver: "Neuer Förderer",
          version: 1,
          notes: "",
        }),
    } as const;
    await match(await act[field as keyof typeof act](), field === "file" ? 201 : 200);
    expect(await match(await a.request())).toMatchObject({ approval: null });
    await match(
      await a.request("/einreichen", "POST", { checksum: view.checksum, submittedAt: timestamp }),
      409,
    );
  },
);

it("keeps notes independent and never revives approval after restoring content or discarding", async () => {
  const f = await setupApplication();
  using _db = f.sqlite;
  const a = await f.makeCase();
  await a.prepare();
  const view = await a.approve();
  const path = `/akten/${a.id}`;
  await match(await f.api(path, "PUT", { ...funding, version: 1, notes: "Testnotiz" }));
  expect(await match(await a.request())).toMatchObject({ approval: { checksum: view.checksum } });
  await match(await a.request("/weg", "PUT", { version: 4, way: { kind: "post" } }));
  await match(await a.request("/weg", "PUT", { version: 5, way: portal }));
  expect(await match(await a.request())).toMatchObject({ approval: null });
  await a.approve();
  await match(
    await f.api(`${path}/status`, "POST", { version: 2, status: "verworfen", reason: "Testgrund" }),
  );
  await match(await f.api(`${path}/status`, "POST", { version: 3, status: "entwurf" }));
  expect(await match(await a.request())).toMatchObject({ approval: null });
});

it("blocks approval when the generated PDF pushes attachments over the aggregate limit", async () => {
  const f = await setupApplication();
  using _db = f.sqlite;
  const a = await f.makeCase();
  await a.prepare({ kind: "post" });
  const first = await a.view();
  const response = await a.request(`/vorschau/pdf?checksum=${first.checksum}`);
  const original = Buffer.from(await response.arrayBuffer());
  const end = original.lastIndexOf("startxref");
  const padded = Buffer.concat([
    original.subarray(0, end),
    Buffer.alloc(7_500_000 - original.length - 2, 32),
    Buffer.from("\n\n"),
    original.subarray(end),
  ]);
  await match(await f.form(`${a.path}/dateien`, "Eins.pdf", padded, { version: "4" }), 201);
  await match(await f.form(`${a.path}/dateien`, "Zwei.pdf", padded, { version: "5" }), 201);
  await match(await f.form(`${a.path}/dateien`, "Test.png", png, { version: "6" }), 400);
  const view = await a.view();
  expect(view.openPoints).toEqual([{ code: "attachments_too_large" }]);
  await match(await a.request("/freigabe", "POST", { checksum: view.checksum }), 409);
});

it("allows a human to close questions and waive costs, then submit a post package without SMTP", async () => {
  const f = await setupApplication();
  using _db = f.sqlite;
  const a = await f.makeCase();
  await a.prepare({ kind: "post" });
  await match(await a.request("/kostenplan", "PUT", { version: 4, items: [] }));
  await match(await a.request("/kostenplan/bestaetigung", "PUT", { version: 5, waived: true }));
  await match(await a.request("/fragen", "POST", { version: 6, question: "Testfrage" }));
  const current = await a.view();
  const questionId = current.questions[0].id;
  await match(
    await a.request(`/fragen/${questionId}`, "PUT", {
      version: 7,
      status: "nicht_noetig",
      answer: "Testbegründung",
    }),
  );
  const view = await a.approve();
  const pdf = await a.request(`/paket/pdf?checksum=${view.checksum}`);
  expect(pdf.headers.get("content-type")).toBe("application/pdf");
  expect(await match(await a.request())).toMatchObject({ mailEnabled: false });
  await match(
    await a.request("/einreichen", "POST", { checksum: view.checksum, submittedAt: timestamp }),
  );
  const submitted = await a.request(`/paket/pdf?checksum=${view.checksum}`);
  expect(Buffer.from(await submitted.arrayBuffer())).toEqual(Buffer.from(await pdf.arrayBuffer()));
});

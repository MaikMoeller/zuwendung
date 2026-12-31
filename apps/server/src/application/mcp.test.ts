import { expect, it } from "vitest";
import { configured, funding } from "../mcp-test-fixture.ts";
import { costs, email, match, png, portal } from "./test-fixture.ts";

it.each(["text", "cover", "cost", "question", "attachment", "name", "giver"] as const)(
  "revokes approval in the same MCP write when %s changes",
  async (change) => {
    const f = await configured({
      from: "verein@example.invalid",
      deliver: async () => {
        throw new Error("Unexpected send");
      },
    });
    const id = await f.makeCase();
    const { token } = await f.issue("schreiben");
    const a = `/akten/${id}/antrag`;
    const call = (name: string, args: object = {}) => f.tool(token, name, { id, ...args });
    const way = change === "cover" ? email : portal;
    await match(await f.api(`${a}/weg`, "PUT", { version: 1, way }));
    await call("antrag_text_schreiben", {
      version: 2,
      heading: "Vorhaben",
      instruction: "",
      text: "Test",
      limit: null,
    });
    await call("antrag_kostenplan_schreiben", { version: 3, items: costs });
    const preview = await match(await f.api(`${a}/vorschau`));
    await match(await f.api(`${a}/freigabe`, "POST", { checksum: preview.checksum }));
    if (way.kind === "portal") {
      const approved = await call("portalpaket_lesen");
      expect(approved.structuredContent).toMatchObject({ checksum: preview.checksum });
    }
    const form = new FormData();
    form.set("file", new File([new Uint8Array(png)], "Test.png"));
    const { file } = await match(
      await f.app.request("/api/vereinsunterlagen", {
        method: "POST",
        body: form,
        headers: { origin: "http://localhost:8210", cookie: f.cookie },
      }),
      201,
    );
    const tasks = {
      text: () =>
        call("antrag_text_schreiben", {
          version: 4,
          textId: preview.texts[0].id,
          heading: "Vorhaben",
          instruction: "",
          text: "Geändert",
          limit: null,
        }),
      cover: () =>
        call("antrag_anschreiben_aendern", {
          version: 4,
          subject: email.subject,
          body: "Geändert",
        }),
      cost: () => call("antrag_kostenplan_schreiben", { version: 4, items: costs.slice(0, 1) }),
      question: () => call("antrag_frage_stellen", { version: 4, question: "Test?" }),
      attachment: () => call("antrag_unterlage_anhaengen", { version: 4, documentId: file.id }),
      name: () => call("akte_angaben_aendern", { version: 1, name: "Neuer Fonds" }),
      giver: () => call("akte_angaben_aendern", { version: 1, giver: "Neuer Geber" }),
    };
    expect((await tasks[change]()).structuredContent).toMatchObject({ approvalRevoked: true });
    expect(await match(await f.api(a))).toMatchObject({ approval: null });
    expect((await call("portalpaket_lesen")).isError).toBe(true);
    await match(
      await f.api(`${a}/versand`, "POST", { checksum: preview.checksum, confirmed: true }),
      409,
    );
    await match(
      await f.api(`${a}/einreichen`, "POST", {
        checksum: preview.checksum,
        submittedAt: f.time.now,
      }),
      409,
    );
    if (change === "name") await call("akte_angaben_aendern", { version: 2, name: funding.name });
    if (change === "giver")
      await call("akte_angaben_aendern", { version: 2, giver: funding.giver });
    if (change === "text")
      await call("antrag_text_schreiben", {
        version: 5,
        textId: preview.texts[0].id,
        heading: "Vorhaben",
        instruction: "",
        text: "Test",
        limit: null,
      });
    expect(await match(await f.api(a))).toMatchObject({ approval: null });
    const read = await call("antrag_lesen");
    expect(read.structuredContent.documents[file.id]).toEqual({
      name: "Test.png",
      type: "image/png",
      size: png.length,
    });
    if (change === "attachment")
      expect(read.structuredContent.files).toEqual([
        { name: "Test.png", type: "image/png", size: png.length },
      ]);
  },
);

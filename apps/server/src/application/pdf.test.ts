import { inflateSync } from "node:zlib";
import type { Application } from "@zuwendung/foerderung";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { expect, it } from "vitest";
import { renderApplication } from "./pdf.ts";

const identity = { club: "Testverein", name: "Testakte", giver: "Stiftung Testwiese" };
const draft = (...texts: string[]): Application => ({
  way: { kind: "post" },
  texts: texts.map((text, index) => ({
    id: String(index),
    heading: "Vorhaben",
    instruction: "",
    text,
    limit: null,
  })),
  cost: { waived: true, items: [] },
  questions: [],
});

// pdf-lib writes each drawn line as one WinAnsi hex string.
const drawnLines = (pdf: Buffer) => {
  const lines: string[] = [];
  // let: advance through the compressed page streams.
  let offset = pdf.indexOf("stream\n");
  while (offset >= 0) {
    const start = offset + "stream\n".length;
    const end = pdf.indexOf("endstream", start);
    try {
      const content = inflateSync(pdf.subarray(start, end)).toString("latin1");
      for (const [, hex] of content.matchAll(/<([0-9A-F]*)> Tj/g))
        lines.push(Buffer.from(hex ?? "", "hex").toString("latin1"));
    } catch {
      // Object streams have no drawn text.
    }
    offset = pdf.indexOf("stream\n", end + "endstream".length);
  }
  return lines;
};

it("wraps at spaces, splits only words wider than a line and keeps every character", async () => {
  const words = Array.from({ length: 120 }, (_, index) => `Wiesenprojekt${index}`);
  const long = "W".repeat(140);
  const { pdf } = await renderApplication(identity, draft(words.join(" "), long, "  Einzug"));
  if (!pdf) throw new Error("Expected a PDF");
  const lines = drawnLines(pdf);
  const wrapped = lines.filter((line) => line.startsWith("Wiesenprojekt"));
  expect(wrapped.length).toBeGreaterThan(5);
  expect(wrapped.join(" ")).toBe(words.join(" "));
  const split = lines.filter((line) => /^W+$/.test(line));
  expect(split.length).toBeGreaterThan(1);
  expect(split.join("")).toBe(long);
  expect(lines).toContain("  Einzug");
  const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
  for (const line of lines) expect(font.widthOfTextAtSize(line, 11)).toBeLessThan(520);
});

it("renders the largest possible draft without blocking the server for long", async () => {
  const text = "Unser Vorhaben für die Wiese ".repeat(1379).slice(0, 40_000);
  const start = performance.now();
  const { pdf } = await renderApplication(identity, draft(...Array(100).fill(text)));
  expect(pdf).not.toBeNull();
  expect(performance.now() - start).toBeLessThan(5000);
}, 30_000);

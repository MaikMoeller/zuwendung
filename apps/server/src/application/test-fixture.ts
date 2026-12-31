import { inflateSync } from "node:zlib";
import type { Way } from "@zuwendung/foerderung";
import { expect, onTestFinished, vi } from "vitest";
import { fixture } from "../app-test-fixture.ts";
import type { Mailer } from "./mail.ts";

export const funding = {
  name: "Testfonds",
  giver: "Stiftung Testwiese",
  kind: "Stiftung",
  sourceUrl: "https://example.invalid/information",
  checkedAt: "2026-12-31",
  deadlineState: "bekannt",
  deadline: "2027-01-03",
  amountState: "unklar",
  amountFromCents: null,
  amountToCents: null,
  rationale: "Testbegründung",
};
export const timestamp = Date.UTC(2026, 11, 31);
export const portal: Extract<Way, { kind: "portal" }> = {
  kind: "portal",
  url: "https://example.invalid/antrag",
};
export const email: Extract<Way, { kind: "email" }> = {
  kind: "email",
  recipient: "testfonds@example.invalid",
  subject: "Projekt Testwiese",
  body: "Guten Tag,\n\nbitte prüfen Sie den Antrag.",
};
export const costs = [
  { kind: "ausgabe", label: "Material", cents: 100 },
  { kind: "foerderung", label: "Zuschuss", cents: 100 },
];
export const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgAB48LdVAAAAABJRU5ErkJggg==",
  "base64",
);

export const match = async (response: Response, expected = 200) => {
  const result = await response.json();
  expect(response.status, JSON.stringify(result)).toBe(expected);
  return result;
};

export const setupApplication = async (mailer?: Mailer, now = () => timestamp) => {
  const f = fixture(now, mailer);
  await match(await f.api("/api/setup", "POST", f.setup), 201);
  const cookie = await f.signIn();
  const api = (path: string, method = "GET", data?: object) =>
    f.api(`/api${path}`, method, data, cookie);
  const form = (
    path: string,
    name: string,
    bytes: Buffer,
    fields: Record<string, string> = {},
    origin = "http://localhost:8210",
  ) => {
    const body = new FormData();
    body.set("file", new File([new Uint8Array(bytes)], name));
    for (const [key, value] of Object.entries(fields)) body.set(key, value);
    return f.app.request(`/api${path}`, { method: "POST", headers: { origin, cookie }, body });
  };
  const makeCase = async () => {
    const { row } = await match(
      await api("/akten", "POST", {
        ...funding,
        notes: "",
        status: "entwurf",
        confirmDuplicate: true,
      }),
      201,
    );
    const path = `/akten/${row.id}/antrag`;
    const request = (suffix = "", method = "GET", data?: object) =>
      api(`${path}${suffix}`, method, data);
    const view = async () => match(await request("/vorschau"));
    const approve = async () => {
      const current = await view();
      await match(await request("/freigabe", "POST", { checksum: current.checksum }));
      return current;
    };
    const prepare = async (way: Way = portal) => {
      await match(await request("/weg", "PUT", { version: 1, way }));
      await match(
        await request("/texte", "PUT", {
          version: 2,
          heading: "Vorhaben",
          instruction: "",
          text: "Unser Vorhaben\nfür die Wiese.",
          limit: null,
        }),
      );
      await match(await request("/kostenplan", "PUT", { version: 3, items: costs }));
    };
    return { id: row.id as string, path, request, view, approve, prepare };
  };
  return { ...f, rawApi: f.api, cookie, api, form, makeCase };
};

/** The time limit of a delivery counts how long this process has run, not the wall clock. */
export const mockUptime = () => {
  const uptime = { ms: 5_000 };
  const spy = vi.spyOn(performance, "now").mockImplementation(() => uptime.ms);
  onTestFinished(() => spy.mockRestore());
  return uptime;
};

// pdf-lib writes each drawn line as one WinAnsi hex string.
export const drawnLines = (pdf: Buffer) => {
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

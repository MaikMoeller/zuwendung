import { readFile, rm } from "node:fs/promises";
import { afterEach, beforeEach, expect, test } from "vitest";
import { fetchPinned, publicAddress, userAgent } from "./network.ts";
import { checkPages } from "./pages.ts";
import { hash } from "./result.ts";
import { parseRobots } from "./robots.ts";
import { tempFolder } from "./test-fixtures.ts";

let folder: string;
beforeEach(async () => {
  folder = await tempFolder();
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

const testNetwork = {
  resolve: async () => [{ address: "127.0.0.1", family: 4 }],
  allowAddress: (ip: string) => ip === "127.0.0.1",
  paceMs: 0,
};

test("rejects nonpublic IPv4, IPv6, IPv4-mapped and NAT64 addresses", () => {
  for (const ip of [
    "0.0.0.0",
    "127.0.0.1",
    "10.1.2.3",
    "100.64.1.2",
    "169.254.169.254",
    "172.16.0.1",
    "192.168.9.9",
    "192.0.2.1",
    "198.18.1.1",
    "224.1.2.3",
    "240.1.2.3",
    "::",
    "::1",
    "fe80::1",
    "fc00::1",
    "ff00::1",
    "2001:db8::1",
    "2002:7f00:1::",
    "::ffff:127.0.0.1",
    "::ffff:a00:1",
    "64:ff9b::a9fe:a9fe",
    "64:ff9b:1::7f00:1",
  ])
    expect(publicAddress(ip), ip).toBe(false);
  for (const ip of ["8.8.8.8", "::ffff:8.8.8.8", "2606:4700::1111"]) {
    expect(publicAddress(ip), ip).toBe(true);
  }
});

test("honors RFC 9309 groups, octets, wildcard, specificity and crawl delay", () => {
  const robots = parseRobots(
    [
      "User-agent: *",
      "Disallow: /",
      "Crawl-delay: 9",
      "User-agent: zuwendungbot",
      "User-agent: OtherBot",
      "Crawl-delay: 1.5",
      "Disallow: /privat/*",
      "Allow: /privat/öffentlich$",
      "Disallow: /code%2f",
      "Disallow: /%7eclub",
      "User-agent: ZuwendungBot",
      "Allow: /gleich",
      "Disallow: /gleich",
      "Disallow: /intern?*",
    ].join("\r\n"),
  );
  const allows = (path: string) => robots.allows(new URL(`https://foerderer.example${path}`));
  expect(robots.delayMs).toBe(1500);
  expect(allows("/hilfe")).toBe(true);
  expect(allows("/privat/entwurf")).toBe(false);
  expect(allows("/privat/%C3%B6ffentlich")).toBe(true);
  expect(allows("/privat/öffentlich?extra")).toBe(false);
  expect(allows("/code%2F")).toBe(false);
  expect(allows("/code/")).toBe(true);
  expect(allows("/~club")).toBe(false);
  expect(allows("/gleich")).toBe(true);
  expect(allows("/intern?query=1")).toBe(false);
  expect(allows("/intern?")).toBe(false);
  expect(allows("/intern")).toBe(true);
  const slow = parseRobots("User-agent: *\nCrawl-delay: 9999");
  expect(slow.delayMs).toBe(10_000);
  expect(slow.allows(new URL("https://foerderer.example/"))).toBe(false);
});

test("pins the checked IP, checks robots again on redirects, and hashes only visible text or PDF bytes", async () => {
  const seen: string[] = [];
  let style = "blue";
  const pdf = "%PDF-1.6\nTest";
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const url = new URL(request.url);
      const host = request.headers.get("host")?.split(":")[0];
      seen.push(host + url.pathname);
      if (request.headers.get("user-agent") !== userAgent)
        return new Response(null, { status: 403 });
      if (url.pathname === "/robots.txt") {
        return new Response(host === "zweite.example" ? "User-agent: *\nDisallow: /verboten" : "");
      }
      if (url.pathname === "/weiter")
        return new Response(null, {
          status: 302,
          headers: { location: `http://zweite.example:${url.port}/verboten` },
        });
      if (url.pathname === "/pdf")
        return new Response(pdf, { headers: { "content-type": "application/pdf" } });
      return new Response(
        "<head><title>Metadaten</title></head><style>p{color:" +
          style +
          "}</style>" +
          "<p>Ein <b>Wort</b> &amp; mehr<br>Zwei</p><script>weg " +
          style +
          "</script>",
        { headers: { "content-type": "text/html" } },
      );
    },
  });
  const url = `http://erstelle.example:${server.port}`;
  try {
    const results = await checkPages(
      [
        { id: "html", url, hash: null },
        { id: "pdf", url: `${url}/pdf`, hash: null },
        { id: "redirect", url: `${url}/weiter`, hash: null },
      ],
      folder,
      testNetwork,
    );
    expect(results[0]).toMatchObject({ ergebnis: "geaendert", hash: hash("Ein Wort & mehr Zwei") });
    expect(await readFile(results[0]?.textdatei ?? "", "utf8")).toBe("Ein Wort & mehr Zwei");
    expect(results[1]).toMatchObject({ ergebnis: "geaendert", hash: hash(pdf) });
    expect(await readFile(results[1]?.textdatei ?? "", "utf8")).toBe(pdf);
    expect(results[2]).toMatchObject({
      ergebnis: "nicht_pruefbar",
      grund: "robots.txt untersagt die Prüfung.",
      endadresse: `http://zweite.example:${server.port}/verboten`,
    });
    expect(seen).toEqual([
      "erstelle.example/robots.txt",
      "erstelle.example/",
      "erstelle.example/pdf",
      "erstelle.example/weiter",
      "zweite.example/robots.txt",
    ]);
    style = "red";
    const repeated = await checkPages(
      [{ id: "html", url, hash: results[0]?.hash ?? null }],
      folder,
      testNetwork,
    );
    expect(repeated[0]).toMatchObject({ ergebnis: "unveraendert", textdatei: null });
  } finally {
    server.stop(true);
  }
});

test("never fetches private targets or excluded domains, even after redirects or mixed DNS", async () => {
  const seen: string[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const url = new URL(request.url);
      seen.push(url.pathname);
      if (url.pathname === "/robots.txt") return new Response("");
      return new Response(null, {
        status: 302,
        headers: {
          location:
            url.pathname === "/stiftung"
              ? "https://www.stiftungssuche.de/stiftung"
              : "http://169.254.169.254/privat",
        },
      });
    },
  });
  const base = `http://weiter.example:${server.port}`;
  try {
    const looked: string[] = [];
    const results = await checkPages(
      [
        { id: "loopback", url: `http://127.0.0.1:${server.port}`, hash: null },
        { id: "dsee", url: "https://sub.d-s-e-e.de./programm", hash: null },
        { id: "reflecta", url: "https://sub.reflecta.network/programm", hash: null },
        { id: "stiftungssuche", url: "https://www.stiftungssuche.de/stiftung", hash: null },
      ],
      folder,
      {
        resolve: async (host) => {
          looked.push(host);
          return [{ address: "127.0.0.1", family: 4 }];
        },
      },
    );
    expect(results.every(({ ergebnis }) => ergebnis === "nicht_pruefbar")).toBe(true);
    expect(looked).toEqual([]);
    expect(seen).toEqual([]);
    const [redirect] = await checkPages(
      [{ id: "weiter", url: base, hash: null }],
      folder,
      testNetwork,
    );
    expect(redirect?.ergebnis).toBe("nicht_pruefbar");
    expect(seen).toEqual(["/robots.txt", "/"]);
    const [excluded] = await checkPages(
      [{ id: "ausgeschlossen", url: `${base}/stiftung`, hash: null }],
      folder,
      testNetwork,
    );
    expect(excluded).toMatchObject({
      ergebnis: "nicht_pruefbar",
      grund: expect.stringMatching(/ausgeschlossen/),
    });
    const mixed = await fetchPinned(new URL(base), 1000, {
      resolve: async () => [
        { address: "8.8.8.8", family: 4 },
        { address: "127.0.0.1", family: 4 },
      ],
    });
    expect(mixed.error).toMatch(/nicht öffentlich/);
  } finally {
    server.stop(true);
  }
});

test("bounds streaming and declared responses, times out and stops at access protection", async () => {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === "/robots.txt") return new Response("");
      if (url.pathname === "/timeout") {
        await Bun.sleep(200);
        return new Response("late");
      }
      if (url.pathname === "/gesperrt") return new Response("Gesperrt", { status: 403 });
      if (url.pathname === "/botschutz") {
        return new Response("<title>Just a moment...</title>", {
          headers: { "content-type": "text/html" },
        });
      }
      if (url.pathname === "/stream")
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(Buffer.alloc(1024));
              controller.enqueue(Buffer.alloc(1024));
              controller.close();
            },
          }),
        );
      return new Response("x".repeat(8 * 1024 * 1024 + 1));
    },
  });
  const url = `http://limits.example:${server.port}`;
  try {
    const stream = await fetchPinned(new URL(`${url}/stream`), 1024, testNetwork);
    expect(stream.error).toMatch(/groß/);
    const timeout = await fetchPinned(new URL(`${url}/timeout`), 1024, {
      ...testNetwork,
      timeoutMs: 25,
    });
    expect(timeout.error).toMatch(/Zeitlimit/);
    const results = await checkPages(
      ["/gesperrt", "/botschutz", "/gross"].map((path) => ({
        id: path,
        url: url + path,
        hash: null,
      })),
      folder,
      testNetwork,
    );
    expect(results.map(({ grund }) => grund)).toEqual([
      expect.stringMatching(/Zugriffsschutz/),
      expect.stringMatching(/Zugriffsschutz/),
      expect.stringMatching(/groß/),
    ]);
  } finally {
    server.stop(true);
  }
});

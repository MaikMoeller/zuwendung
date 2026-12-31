import { rm } from "node:fs/promises";
import { createServer, type Socket } from "node:net";
import { afterEach, beforeEach, expect, test } from "vitest";
import { fetchPinned, publicAddress, webUrl } from "./network.ts";
import { checkPages } from "./pages.ts";
import { parseRobots } from "./robots.ts";
import { tempFolder } from "./test-fixtures.ts";

const net = {
  resolve: async () => [{ address: "127.0.0.1", family: 4 }],
  allowAddress: (ip: string) => ip === "127.0.0.1",
  paceMs: 0,
};
const head = "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n";
let folder: string;
beforeEach(async () => {
  folder = await tempFolder();
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

/** A raw server, so that a response can stop anywhere. */
const raw = async (answer: (socket: Socket) => void) => {
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => {});
    socket.once("data", () => answer(socket));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    port,
    stop: () => {
      for (const socket of sockets) socket.destroy();
      server.close();
    },
  };
};
const ending = async (answer: (socket: Socket) => void) => {
  const server = await raw(answer);
  try {
    return await Promise.race([
      fetchPinned(new URL(`http://a.example:${server.port}/`), 100_000, { ...net, timeoutMs: 300 }),
      Bun.sleep(3000).then(() => "haengt" as const),
    ]);
  } finally {
    server.stop();
  }
};

test("a body that stalls after the headers ends at the time limit", async () => {
  const result = await ending((socket) => socket.write(`${head}Content-Length: 50\r\n\r\nabc`));
  expect(result).toMatchObject({ error: expect.any(String) });
});

test("a dripping body ends at the time limit", async () => {
  let timer: ReturnType<typeof setInterval> | undefined;
  const result = await ending((socket) => {
    socket.write(`${head}Content-Length: 50000\r\n\r\n`);
    timer = setInterval(() => socket.write("x"), 50);
  });
  clearInterval(timer);
  expect(result).toMatchObject({ error: expect.any(String) });
});

test("a cut body is an error and not a page", async () => {
  const result = await ending((socket) => socket.end(`${head}Content-Length: 50\r\n\r\nabc`));
  expect(result).toMatchObject({ error: expect.any(String) });
});

test("a cut chunked body is an error and not a page", async () => {
  const result = await ending((socket) =>
    socket.end(`${head}Transfer-Encoding: chunked\r\n\r\n3\r\nabc\r\n`),
  );
  expect(result).toMatchObject({ error: expect.any(String) });
});

test("a hostile robots.txt does not block the run", () => {
  const rules = "Disallow: /b\n".repeat(39_000);
  const robots = parseRobots(`User-agent: *\n${rules}`);
  const url = new URL(`https://a.example/${"%C3%A4".repeat(670)}`);
  const start = performance.now();
  robots.allows(url);
  expect(performance.now() - start).toBeLessThan(1000);
});

test("a robots.txt with many wildcards does not block the run", () => {
  const rule = `Disallow: /${"*a".repeat(2000)}*b\n`;
  const robots = parseRobots(`User-agent: *\n${rule.repeat(Math.floor(512_000 / rule.length))}`);
  const start = performance.now();
  robots.allows(new URL(`https://a.example/${"a".repeat(4000)}`));
  expect(performance.now() - start).toBeLessThan(1000);
});

test("no spelling of an internal address is public", () => {
  for (const ip of [
    "127.0.0.1",
    "10.1.2.3",
    "172.31.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "255.255.255.255",
    "::",
    "::1",
    "::7f00:1",
    "::ffff:127.0.0.1",
    "::ffff:a9fe:a9fe",
    "0:0:0:0:0:ffff:10.0.0.1",
    "::ffff:0:127.0.0.1",
    "64:ff9b::7f00:1",
    "64:ff9b:1::7f00:1",
    "2002:7f00:1::",
    "2001:0:7f00:1::",
    "2001:db8::1",
    "fe80::1",
    "fe80::1%1",
    "fec0::1",
    "fc00::1",
    "fd12::1",
    "ff02::1",
    "100::1",
  ])
    expect(publicAddress(ip), ip).toBe(false);
  expect(publicAddress("::ffff:8.8.8.8")).toBe(true);
  expect(publicAddress("2a00:1450:4001::1")).toBe(true);
});

test("numeric host spellings and foreign schemes are refused without a request", async () => {
  let asked = 0;
  const resolve = async () => {
    asked += 1;
    return [{ address: "127.0.0.1", family: 4 }];
  };
  for (const host of [
    "2130706433",
    "0x7f.1",
    "0177.0.0.1",
    "127.1",
    "[::ffff:7f00:1]",
    "127.0.0.1.",
  ])
    expect((await fetchPinned(new URL(`http://${host}:9/`), 10, { resolve })).error, host).toMatch(
      /nicht öffentlich/,
    );
  expect(asked).toBe(0);
  for (const url of ["file:///c:/x", "ftp://a.example/", "http://u:p@a.example/", "data:,x"])
    expect(webUrl(url).error, url).toBeDefined();
});

test("a second DNS answer cannot replace the checked one", async () => {
  let asked = 0;
  const seen: string[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (request) => {
      seen.push(request.headers.get("host") ?? "");
      return new Response("ok");
    },
  });
  try {
    const url = new URL(`http://rebind.example:${server.port}/`);
    const resolve = async () => {
      asked += 1;
      return [{ address: "127.0.0.1", family: 4 }];
    };
    expect((await fetchPinned(url, 100, { ...net, resolve })).value?.status).toBe(200);
    expect(asked).toBe(1);
    expect(seen).toEqual([url.host]);
  } finally {
    server.stop(true);
  }
});

test("page data cannot forge a second output line or leave the folder", async () => {
  const lines: string[] = [];
  const [result] = await checkPages(
    [{ id: '../../x"}\n{"id":"b"', url: "http://127.0.0.1:9/", hash: null }],
    folder,
    { paceMs: 0, report: (row) => lines.push(JSON.stringify(row)) },
  );
  expect(result?.ergebnis).toBe("nicht_pruefbar");
  expect(lines.join("\n").split("\n")).toHaveLength(1);
});

test("a proxy from the environment does not take over the pinned connection", async () => {
  const seen: string[] = [];
  const serve = (name: string) =>
    Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () => {
        seen.push(name);
        return new Response(name);
      },
    });
  const [target, proxy] = [serve("ziel"), serve("proxy")];
  try {
    const module = new URL("./network.ts", import.meta.url).href;
    const code = `import { fetchPinned } from ${JSON.stringify(module)};
      await fetchPinned(new URL("http://a.example:${target.port}/"), 100, {
        resolve: async () => [{ address: "127.0.0.1", family: 4 }], allowAddress: () => true });`;
    const address = `http://127.0.0.1:${proxy.port}`;
    const child = Bun.spawn([process.execPath, "-e", code], {
      env: { ...process.env, HTTP_PROXY: address, http_proxy: address, NO_PROXY: "", no_proxy: "" },
    });
    await child.exited;
    expect(seen).toEqual(["ziel"]);
  } finally {
    target.stop(true);
    proxy.stop(true);
  }
});

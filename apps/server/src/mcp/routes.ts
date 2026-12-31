import { createMcpEndpoint } from "@speicherstadt/mcp";
import { Hono } from "hono";
import { type Access, type AccessService, accessBearer } from "../accesses.ts";
import { mcpServer, reportMcpError, type Tools } from "./server.ts";

/** Room for the largest programme `treffer_anlegen` accepts, a test holds both together. */
export const maxMcpBodyBytes = 4 * 1024 * 1024;
const minute = 60_000;
const maxRequests = 120;

const rateLimiter = () => {
  const recent = new Map<string, number[]>();
  return (id: string, now: number) => {
    const cutoff = now - minute;
    for (const [key, timestamps] of recent)
      if ((timestamps.at(-1) ?? 0) <= cutoff) recent.delete(key);
    const calls = (recent.get(id) ?? []).filter((timestamp) => timestamp > cutoff);
    if (calls.length >= maxRequests) {
      return Math.max(1, Math.ceil(((calls[0] ?? now) - cutoff) / 1000));
    }
    calls.push(now);
    recent.set(id, calls);
    return 0;
  };
};

const readBody = async (request: Request) => {
  if (Number(request.headers.get("content-length")) > maxMcpBodyBytes) return null;
  if (!request.body) return new ArrayBuffer(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  try {
    // let: track the byte count as chunks arrive so oversized streams are stopped immediately.
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Bun.concatArrayBuffers(chunks);
      size += value.byteLength;
      if (size > maxMcpBodyBytes) {
        void reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
};

const rpcError = (code: number, message: string, id: string | number | null = null) => ({
  jsonrpc: "2.0",
  error: { code, message },
  id,
});

type Caller = { access: Access; active: () => boolean };

export const mcpRoutes = (
  service: AccessService,
  toolsFor: (access: Access) => Tools,
  url: string,
  now: () => number,
) => {
  const origin = new URL(url).origin;
  const limit = rateLimiter();
  const endpoint = createMcpEndpoint({
    allowedOrigins: [origin],
    maxRequestBodySize: maxMcpBodyBytes,
    server: ({ authInfo }) => {
      if (!authInfo?.extra) throw new Error("Missing MCP access");
      const { access, active } = authInfo.extra as Caller;
      return mcpServer(toolsFor(access), active);
    },
    onError: reportMcpError,
  });
  const routes = new Hono();
  routes.use("*", async (c, next) => {
    await next();
    // Set last: Hono drops earlier headers when a handler returns a finished Response.
    c.header("Cache-Control", "no-store");
  });
  return routes.all("/", async (c) => {
    const source = c.req.header("origin");
    if (source !== undefined && source !== origin)
      return c.json(rpcError(-32000, "Forbidden: Origin not allowed"), 403);
    const request = c.req.raw;
    const token = accessBearer(request.headers);
    const timestamp = now();
    const access = token && service.authenticate(token, timestamp);
    const unauthorized = () =>
      c.json({ error: "unauthorized" }, 401, { "WWW-Authenticate": "Bearer" });
    if (!token || !access) return unauthorized();

    const retryAfter = limit(access.id, timestamp);
    if (retryAfter)
      return c.json(rpcError(-32000, "Too many requests"), 429, {
        "Retry-After": String(retryAfter),
      });
    service.used(access.id, timestamp);
    if (request.method !== "POST") return c.body(null, 405, { Allow: "POST" });

    const bytes = await readBody(request);
    if (!bytes) return c.json(rpcError(-32000, "Payload Too Large"), 413);
    const active = () => service.authenticate(token, now())?.id === access.id;
    if (!active()) return unauthorized();
    const message = parseMessage(bytes);
    if (message === undefined) return c.json(rpcError(-32700, "Parse error"), 400);
    if (Array.isArray(message))
      return c.json(rpcError(-32600, "Invalid Request: JSON-RPC batches are not supported"), 400);
    if (message?.method === "subscriptions/listen") {
      const id =
        typeof message.id === "string" || typeof message.id === "number" ? message.id : null;
      const modern = request.headers.get("mcp-protocol-version") === "2026-07-28";
      return c.json(
        rpcError(-32601, "Method not found: subscriptions/listen", id),
        modern ? 404 : 200,
      );
    }

    const headers = new Headers(request.headers);
    headers.delete("authorization");
    headers.delete("cookie");
    const caller: Caller = { access, active };
    return endpoint(new Request(request, { headers, body: bytes }), {
      authInfo: { token: "", clientId: access.id, scopes: [access.right], extra: caller },
    });
  });
};

const parseMessage = (
  bytes: ArrayBuffer,
): { method?: unknown; id?: unknown } | null | undefined => {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
};

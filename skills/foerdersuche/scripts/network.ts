import { lookup } from "node:dns/promises";
import { request as http, type IncomingMessage } from "node:http";
import { request as https } from "node:https";
import { BlockList, isIP } from "node:net";
import { failure, type Result, success } from "./result.ts";

const blockedHosts = [
  "d-s-e-e.de",
  "deutsche-stiftung-engagement-und-ehrenamt.de",
  "reflecta.network",
  "reflecta.org",
  "stiftungssuche.de",
];
const ipv4 = new BlockList();
for (const [ip, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const)
  ipv4.addSubnet(ip, bits);

const ipv6Global = new BlockList();
ipv6Global.addSubnet("2000::", 3, "ipv6");
const ipv6Reserved = new BlockList();
for (const [ip, bits] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const)
  ipv6Reserved.addSubnet(ip, bits, "ipv6");

export function publicAddress(ip: string): boolean {
  if (isIP(ip) === 4) return !ipv4.check(ip);
  if (isIP(ip) !== 6 || ip.includes("%")) return false;
  const canonical = new URL(`http://[${ip}]/`).hostname;
  const mapped = /^\[::ffff:([\da-f]+):([\da-f]+)\]$/i.exec(canonical);
  if (mapped?.[1] && mapped[2]) {
    const high = Number.parseInt(mapped[1], 16);
    const low = Number.parseInt(mapped[2], 16);
    return publicAddress([high >> 8, high & 255, low >> 8, low & 255].join("."));
  }
  // IPv6 global unicast only. This also excludes both special-use NAT64 prefixes.
  return ipv6Global.check(ip, "ipv6") && !ipv6Reserved.check(ip, "ipv6");
}

const hostname = (url: URL) => url.hostname.replace(/^\[|\]$|\.+$/g, "");
export function webUrl(raw: string, base?: URL): Result<URL> {
  const url = URL.parse(raw, base);
  if (
    !url ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    !url.hostname ||
    url.href.length > 4096
  )
    return failure("Ungültige Webadresse.");
  url.hash = "";
  const host = hostname(url);
  if (blockedHosts.some((blocked) => host === blocked || host.endsWith(`.${blocked}`))) {
    return failure("Diese Quelle ist von der automatischen Prüfung ausgeschlossen.");
  }
  return success(url);
}

export const robotName = "ZuwendungBot";
export const userAgent = `${robotName}/1.0`;
export const redirectCodes = new Set([301, 302, 303, 307, 308]);
export const maxRedirects = 5;
export const requestTarget = (url: URL) =>
  url.href.slice(url.origin.length).split("#", 1)[0] ?? "/";

type Address = { address: string; family: number };
export type NetworkOptions = {
  resolve?: (host: string) => Promise<Address[]>;
  allowAddress?: (address: string) => boolean;
  timeoutMs?: number;
};

export type WebResponse = {
  status: number;
  contentType: string;
  location: string | null;
  body: Buffer;
  botProtection: boolean;
};

function responseHead(response: IncomingMessage): WebResponse {
  return {
    status: response.statusCode ?? 0,
    contentType: response.headers["content-type"] ?? "",
    location: response.headers.location ?? null,
    body: Buffer.alloc(0),
    botProtection:
      response.headers["cf-mitigated"] === "challenge" ||
      [401, 403, 429].includes(response.statusCode ?? 0),
  };
}

function readResponse(
  response: IncomingMessage,
  limit: number,
  done: (result: Result<WebResponse>) => void,
) {
  const head = responseHead(response);
  const encoding = response.headers["content-encoding"]?.toLowerCase();
  if (head.status === 206) {
    done(failure("Der Server hat nur einen Teil der Antwort geliefert."));
    response.destroy();
    return;
  }
  if (head.status < 200 || head.status >= 300 || head.botProtection) {
    done(success(head));
    response.destroy();
    return;
  }
  if ((encoding && encoding !== "identity") || Number(response.headers["content-length"]) > limit) {
    done(failure("Antwort ist zu groß oder hat eine unerwartete Kodierung."));
    response.destroy();
    return;
  }
  const chunks: Buffer[] = [];
  let length = 0;
  response.on("data", (chunk: Buffer) => {
    length += chunk.length;
    if (length > limit) {
      done(failure("Antwort ist zu groß."));
      response.destroy();
      return;
    }
    chunks.push(chunk);
  });
  response.on("error", () => done(failure("Antwort wurde unterbrochen.")));
  response.on("end", () => done(success({ ...head, body: Buffer.concat(chunks, length) })));
}

// Connects to the checked IP. Host keeps HTTP routing and TLS verification tied to the URL.
// Returns null when no response arrived, so the caller may try the next checked address.
function connect(
  url: URL,
  address: Address,
  servername: string | undefined,
  limit: number,
  signal: AbortSignal,
): Promise<Result<WebResponse> | null> {
  const secure = url.protocol === "https:";
  return new Promise((done) => {
    const request = (secure ? https : http)(
      {
        protocol: url.protocol,
        hostname: address.address,
        port: url.port || (secure ? 443 : 80),
        family: address.family,
        path: requestTarget(url),
        servername,
        rejectUnauthorized: true,
        agent: false,
        signal,
        headers: { Host: url.host, "User-Agent": userAgent, "Accept-Encoding": "identity" },
      },
      (response) => readResponse(response, limit, done),
    );
    request.on("error", () => done(null));
    request.end();
  });
}

export async function fetchPinned(
  url: URL,
  limit: number,
  options: NetworkOptions = {},
): Promise<Result<WebResponse>> {
  const checked = webUrl(url.href);
  if (checked.error !== undefined) return checked;
  const host = hostname(url);
  const allow = options.allowAddress ?? publicAddress;
  const resolve = options.resolve ?? ((name) => lookup(name, { all: true }));
  const signal = AbortSignal.timeout(options.timeoutMs ?? 15_000);
  let stopResolving: (() => void) | undefined;
  try {
    const family = isIP(host);
    const addresses = family
      ? [{ address: host, family }]
      : await Promise.race([
          resolve(host),
          new Promise<null>((resolveTimeout) => {
            stopResolving = () => resolveTimeout(null);
            signal.addEventListener("abort", stopResolving, { once: true });
          }),
        ]);
    if (signal.aborted) return failure("Zeitlimit für die Anfrage erreicht.");
    if (
      !addresses?.length ||
      addresses.some((ip) => isIP(ip.address) !== ip.family || !allow(ip.address))
    ) {
      return failure("Die Adresse ist nicht öffentlich oder konnte nicht aufgelöst werden.");
    }
    // IPv4 first: machines without working IPv6 are common.
    const ordered = [...addresses].sort((a, b) => a.family - b.family);
    for (const candidate of ordered) {
      const response = await connect(url, candidate, family ? undefined : host, limit, signal);
      if (response) return response;
      if (signal.aborted) return failure("Zeitlimit für die Anfrage erreicht.");
    }
    return failure("Verbindung fehlgeschlagen.");
  } catch {
    return failure("Adresse konnte nicht aufgelöst oder geladen werden.");
  } finally {
    if (stopResolving) signal.removeEventListener("abort", stopResolving);
  }
}

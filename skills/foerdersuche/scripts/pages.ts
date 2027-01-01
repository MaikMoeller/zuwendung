import {
  fetchPinned,
  maxRedirects,
  type NetworkOptions,
  redirectCodes,
  type WebResponse,
  webUrl,
} from "./network.ts";
import { failure, hash, type Result, success } from "./result.ts";
import { parseRobots, type Robots } from "./robots.ts";
import { savePage } from "./state.ts";
import { htmlText, normalizeText } from "./text.ts";

const maxPage = 8 * 1024 * 1024;
const maxRobots = 512_000;
const minDelayMs = 1_000;
export type PageInput = { id: string; url: string; hash: string | null };
type PageResult = {
  id: string;
  ergebnis: "unveraendert" | "geaendert" | "nicht_pruefbar";
  hash: string | null;
  textdatei: string | null;
  grund: string | null;
  endadresse: string | null;
};

function scheduler(options: NetworkOptions, pace: number) {
  const last = new Map<string, number>();
  const delays = new Map<string, number>();
  const hostKey = (url: URL) => url.hostname.replace(/\.+$/, "");
  return {
    setDelay(url: URL, delay: number) {
      const host = hostKey(url);
      delays.set(host, Math.max(delay, delays.get(host) ?? 0));
    },
    async get(url: URL, limit: number) {
      const host = hostKey(url);
      const wait =
        (last.get(host) ?? -Infinity) + Math.max(pace, delays.get(host) ?? 0) - performance.now();
      if (wait > 0) await Bun.sleep(wait);
      const response = await fetchPinned(url, limit, options);
      last.set(host, performance.now());
      return response;
    },
  };
}

async function getRobots(
  origin: URL,
  network: ReturnType<typeof scheduler>,
): Promise<Result<Robots>> {
  let url = new URL("/robots.txt", origin);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const response = await network.get(url, maxRobots);
    if (response.error !== undefined) return response;
    const { status, body, botProtection, location } = response.value;
    if (botProtection || status >= 500)
      return failure("robots.txt ist wegen Zugriffsschutz oder Serverfehler nicht prüfbar.");
    if (status >= 400 && status < 500) return success(parseRobots(""));
    if (status >= 200 && status < 300) {
      const text = body.toString("utf8");
      if (/<(?:!doctype\s+html|html\b)/i.test(text))
        return failure("robots.txt enthält eine HTML-Seite.");
      return success(parseRobots(text));
    }
    const next =
      location && redirectCodes.has(status)
        ? webUrl(location, url)
        : failure("robots.txt ist nicht prüfbar.");
    if (next.error !== undefined) return next;
    url = next.value;
  }
  return failure("robots.txt wurde zu oft weitergeleitet.");
}

function decodePage(response: WebResponse): Result<string | Buffer> {
  const [type] = response.contentType.toLowerCase().split(";", 1);
  if (type?.trim() === "application/pdf" || response.body.subarray(0, 5).toString() === "%PDF-") {
    return response.body.subarray(0, 5).toString() === "%PDF-"
      ? success(response.body)
      : failure("Antwort ist keine PDF-Datei.");
  }
  if (type && !["text/html", "application/xhtml+xml", "text/plain"].includes(type.trim())) {
    return failure("Dateityp ist nicht prüfbar.");
  }
  const charset =
    /charset\s*=\s*["']?([\w-]+)/i.exec(response.contentType)?.[1] ??
    /<meta\b[^>]*charset\s*=\s*["']?([\w-]+)/i.exec(
      response.body.subarray(0, 2048).toString("ascii"),
    )?.[1] ??
    "utf-8";
  try {
    const raw = new TextDecoder(charset).decode(response.body);
    if (
      /_cf_chl_opt|<title>\s*(?:just a moment|attention required|access denied)[.! ]*<\/title>/i.test(
        raw,
      )
    ) {
      return failure("Die Seite zeigt einen Zugriffsschutz.");
    }
    const text = type?.trim() === "text/plain" ? normalizeText(raw) : htmlText(raw);
    return text ? success(text) : failure("Die Seite enthält keinen prüfbaren Text.");
  } catch {
    return failure("Der Seitentext konnte nicht gelesen werden.");
  }
}

type Loaded = { url: string | null; result: Result<string | Buffer> };
async function loadPage(
  input: PageInput,
  network: ReturnType<typeof scheduler>,
  robots: Map<string, Result<Robots>>,
): Promise<Loaded> {
  let next = webUrl(input.url);
  let finalUrl: string | null = null;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (next.error !== undefined) return { url: finalUrl, result: next };
    const url = next.value;
    finalUrl = url.href;
    const origin = url.origin;
    const robot = robots.get(origin) ?? (await getRobots(url, network));
    robots.set(origin, robot);
    if (robot.error !== undefined) return { url: finalUrl, result: robot };
    const policy = robot.value;
    network.setDelay(url, policy.delayMs);
    if (!policy.allows(url))
      return { url: finalUrl, result: failure("robots.txt untersagt die Prüfung.") };
    const page = await network.get(url, maxPage);
    if (page.error !== undefined) return { url: finalUrl, result: page };
    const { status, location, botProtection } = page.value;
    if (botProtection)
      return { url: finalUrl, result: failure("Die Seite zeigt einen Zugriffsschutz.") };
    if (redirectCodes.has(status) && location) {
      next = webUrl(location, url);
      continue;
    }
    return {
      url: finalUrl,
      result:
        status >= 200 && status < 300 ? decodePage(page.value) : failure(`HTTP-Status ${status}.`),
    };
  }
  return { url: finalUrl, result: failure("Die Seite wurde zu oft weitergeleitet.") };
}

export async function checkPages(
  inputs: PageInput[],
  folder: string,
  options: NetworkOptions & { paceMs?: number; report?: (result: PageResult) => void } = {},
): Promise<PageResult[]> {
  const network = scheduler(options, options.paceMs ?? minDelayMs);
  const robots = new Map<string, Result<Robots>>();
  const results: PageResult[] = [];
  const add = (result: PageResult) => {
    results.push(result);
    options.report?.(result);
  };
  for (const input of inputs) {
    const { url, result } = await loadPage(input, network, robots);
    const base = { id: input.id, endadresse: url };
    const problem = (reason: string): PageResult => ({
      ...base,
      ergebnis: "nicht_pruefbar",
      hash: null,
      textdatei: null,
      grund: reason,
    });
    if (result.error !== undefined) {
      add(problem(result.error));
      continue;
    }
    const digest = hash(result.value);
    const changed = digest !== input.hash;
    const file = changed ? await savePage(folder, result.value) : success(null);
    add(
      file.error !== undefined
        ? problem(file.error)
        : {
            ...base,
            ergebnis: changed ? "geaendert" : "unveraendert",
            hash: digest,
            textdatei: file.value,
            grund: null,
          },
    );
  }
  return results;
}

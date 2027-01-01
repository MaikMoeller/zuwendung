import { rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fetchPinned, maxRedirects, redirectCodes, webUrl } from "./network.ts";
import { failure, hash, type Result, success } from "./result.ts";
import { recordedHash } from "./state.ts";
import { decodeEntities, htmlText } from "./text.ts";
import { maxArchive, readZip } from "./zip.ts";

const exportUrl = "https://www.foerderdatenbank.de/FDB/WS/export";
const attribution =
  "Bundesministerium für Wirtschaft und Energie, Förderdatenbank des Bundes, CC BY-ND 4.0";
const license = "https://creativecommons.org/licenses/by-nd/4.0/";
/** The path becomes the id on the command line, so other characters than these are passed over. */
const programPath =
  /^BMWI\/FDB\/Content\/DE\/Foerderprogramm\/(Bund|Land|EU)\/(?:[\w.-]+\/)*[\w.-]+\.xml$/;
const linkPath = /^BMWI\/FDB\/Content\/DE\/ExternerLink\/.+\.xml$/;
const unknown = "unklar";
const decoder = new TextDecoder("utf-8", { fatal: true });

export type ExportFilter = {
  ebene: "bund" | "land" | "eu";
  gebiet: string;
  berechtigt: string;
  bereiche: string[];
  max: number;
  /** Continue behind this entry, so open entries cannot block the rest. */
  nach?: string | undefined;
};

const aliases: Record<string, string> = {
  _bundesweit: "bundesweit",
  schlesig_holstein: "schleswig_holstein",
  de_sh: "schleswig_holstein",
  de_ni: "niedersachsen",
  de_st: "sachsen_anhalt",
};

export function category(value: string) {
  const key = value
    .trim()
    .toLowerCase()
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss")
    .replace(/[\s-]+/g, "_");
  return Object.hasOwn(aliases, key) ? (aliases[key] ?? key) : key;
}

function property(xml: string, name: string) {
  return new RegExp(
    `<property\\s+name="gsb:${name}"[^>]*>\\s*<(text|value)>([\\s\\S]*?)</\\1>`,
  ).exec(xml)?.[2];
}

const richText = (xml: string, name: string) => {
  const raw = decodeEntities(property(xml, name) ?? "").trim();
  return htmlText(raw.replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1"));
};

function categories(xml: string, group: string) {
  const pattern = new RegExp(`target:/BMWI/SiteGlobals/Categories/FDB/${group}/([\\w-]+)`, "g");
  return [...new Set([...xml.matchAll(pattern)].map((match) => category(match[1] ?? "")))].sort();
}

function externalLinks(xml: string, links: Map<string, string>) {
  const pattern = /target:\/(BMWI\/FDB\/Content\/DE\/ExternerLink\/[^"'<>\s&]+)(?:["']|&quot;)/g;
  const preferred =
    /<property name="gsb:cl2CustServices"[^>]*>[\s\S]*?<\/property>/.exec(xml)?.[0] ?? "";
  return [
    ...new Set(
      [...preferred.matchAll(pattern), ...decodeEntities(xml).matchAll(pattern)]
        .map((match) => links.get(`${match[1] ?? ""}.xml`))
        .filter((url): url is string => url !== undefined),
    ),
  ];
}

function excerpt(value: string, limit: number) {
  const chars = Array.from(value);
  return chars.length <= limit
    ? value || unknown
    : `${chars
        .slice(0, limit - 1)
        .join("")
        .trimEnd()}…`;
}

function program(
  path: string,
  xml: string,
  links: Map<string, string>,
  filter: ExportFilter,
  now: number,
) {
  const expiration = property(xml, "dateOfExpiration");
  const expires = Date.parse(expiration?.trim() ?? "");
  if (Number.isFinite(expires) && expires <= now) return null;
  const gebiete = categories(xml, "Foerdergebiet");
  const berechtigte = categories(xml, "Foerderberechtigte");
  const bereiche = categories(xml, "Foerderbereich");
  if (gebiete.length && !gebiete.includes(filter.gebiet) && !gebiete.includes("bundesweit"))
    return null;
  if (berechtigte.length && !berechtigte.includes(filter.berechtigt)) return null;
  if (bereiche.length && !filter.bereiche.some((key) => bereiche.includes(key))) return null;

  const titel = richText(xml, "title");
  const haupttext = richText(xml, "bodyText");
  const zusammenfassung = richText(xml, "summary") || richText(xml, "teaserText") || haupttext;
  const antragsstatus = richText(xml, "header");
  const antragsberechtigung = richText(xml, "regulatoryFWork");
  const frist = richText(xml, "procInfluence");
  // The export holds a few empty shells. There is nothing to check, and a filled one shows up later.
  if (![titel, zusammenfassung, antragsstatus, antragsberechtigung, frist].some(Boolean))
    return null;
  const urls = externalLinks(xml, links);
  const digest = hash(
    JSON.stringify([
      titel,
      zusammenfassung,
      antragsberechtigung,
      frist,
      expiration,
      haupttext,
      antragsstatus,
      gebiete,
      berechtigte,
      bereiche,
      urls,
    ]),
  );
  const relative = path.slice("BMWI/".length, -4);
  return {
    id: relative,
    hash: digest,
    titel: excerpt(titel, 180),
    zusammenfassung: excerpt(zusammenfassung, 240),
    antragsstatus: excerpt(antragsstatus, 160),
    antragsberechtigung: excerpt(antragsberechtigung, 200),
    frist: excerpt(frist, 160),
    gebiete: gebiete.length ? gebiete : unknown,
    berechtigte: berechtigte.length ? berechtigte : unknown,
    bereiche: bereiche.length ? bereiche : unknown,
    foerdererLinks: urls.length ? urls.slice(0, 5) : unknown,
    programmLink:
      "https://www.foerderdatenbank.de/" +
      relative.split("/").map(encodeURIComponent).join("/") +
      ".html",
    quelle: attribution,
    lizenzLink: license,
  };
}

/**
 * A misspelt topic would match nothing and look like an empty export.
 * Without any topics in the export there is nothing to compare, so the check is skipped.
 */
function unknownTopics(programs: string[], filter: ExportFilter) {
  const known = new Set(programs.flatMap((xml) => categories(xml, "Foerderbereich")));
  const wrong = filter.bereiche.filter((key) => !known.has(key));
  if (!known.size || !wrong.length) return null;
  return `Diese Themen gibt es auf der Ebene ${filter.ebene} nicht: ${wrong.join(", ")}. Möglich sind: ${[...known].sort().join(", ")}.`;
}

type Program = NonNullable<ReturnType<typeof program>> & { ergebnis: "neu" | "geaendert" };
export async function listExport(
  bytes: Buffer,
  folder: string,
  filter: ExportFilter,
  now: number = Date.now(),
): Promise<Result<Program[]>> {
  const archive = readZip(
    bytes,
    (path) => linkPath.test(path) || programPath.exec(path)?.[1]?.toLowerCase() === filter.ebene,
  );
  if (archive.error !== undefined) return archive;
  const links = new Map<string, string>();
  const programs: Program[] = [];
  let waiting = filter.nach !== undefined;
  try {
    for (const [path, content] of archive.value) {
      if (!linkPath.test(path)) continue;
      const xml = decoder.decode(content);
      const raw = property(xml, "url");
      if (!raw) continue;
      const address = webUrl(decodeEntities(raw).trim());
      if (address.value) links.set(path, address.value.href);
    }
    const entries = [...archive.value]
      .filter(([path]) => programPath.test(path))
      .map(([path, content]) => [path, decoder.decode(content)] as const);
    const wrong = unknownTopics(
      entries.map(([, xml]) => xml),
      filter,
    );
    if (wrong) return failure(wrong);
    for (const [path, xml] of entries) {
      if (waiting) {
        waiting = path !== `BMWI/${filter.nach}.xml`;
        continue;
      }
      const entry = program(path, xml, links, filter, now);
      if (!entry) continue;
      const previous = await recordedHash(folder, entry.id);
      if (previous.error !== undefined) return previous;
      if (previous.value === entry.hash) continue;
      programs.push({ ...entry, ergebnis: previous.value === null ? "neu" : "geaendert" });
      if (programs.length === filter.max) break;
    }
  } catch {
    return failure("Der Export enthält ungültige Programmdaten.");
  }
  if (waiting) return failure("Die Kennung bei --nach steht nicht im Export. Beginne ohne --nach.");
  return success(programs);
}

async function readExport(file: string): Promise<Result<Buffer>> {
  try {
    const info = await stat(file);
    if (!info.isFile() || info.size > maxArchive)
      return failure("Exportdatei ist keine ZIP-Datei in zulässiger Größe.");
    const bytes = Buffer.from(
      await Bun.file(file)
        .slice(0, maxArchive + 1)
        .arrayBuffer(),
    );
    return bytes.length <= maxArchive ? success(bytes) : failure("Exportdatei ist zu groß.");
  } catch {
    return failure("Exportdatei konnte nicht gelesen werden.");
  }
}

const cacheMs = 24 * 60 * 60 * 1000;

/** Uses the given file, else a download that is reused for a day. */
export async function loadExport(folder: string, file?: string): Promise<Result<Buffer>> {
  if (file) return readExport(file);
  const cache = join(folder, "export.zip");
  const info = await stat(cache).catch(() => null);
  // File times have fractions of a millisecond, Date.now() does not.
  const age = Date.now() - Math.floor(info?.mtimeMs ?? 0);
  if (age >= 0 && age < cacheMs) {
    const saved = await readExport(cache);
    if (saved.value && !readZip(saved.value, () => false).error) return saved;
  }
  const loaded = await download();
  if (loaded.error !== undefined) return loaded;
  const checked = readZip(loaded.value, () => false);
  if (checked.error !== undefined) return checked;
  const temp = join(folder, `.export-${crypto.randomUUID()}`);
  try {
    await writeFile(temp, loaded.value, { flag: "wx", mode: 0o600 });
    await rename(temp, cache);
  } catch {
    await rm(temp, { force: true }).catch(() => undefined);
  }
  return loaded;
}

async function download(): Promise<Result<Buffer>> {
  let url = new URL(exportUrl);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const response = await fetchPinned(url, maxArchive, { timeoutMs: 5 * 60_000 });
    if (response.error !== undefined) return response;
    const { status, location, body, botProtection } = response.value;
    if (status === 200 && !botProtection) return success(body);
    if (!location || !redirectCodes.has(status))
      return failure("Der Bundesexport konnte nicht geladen werden.");
    const next = webUrl(location, url);
    if (!next.value || next.value.origin !== url.origin)
      return failure("Der Bundesexport verweist auf eine unerwartete Adresse.");
    url = next.value;
  }
  return failure("Der Bundesexport wurde zu oft weitergeleitet.");
}

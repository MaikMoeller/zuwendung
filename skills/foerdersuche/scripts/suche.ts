import { category, type ExportFilter, listExport, loadExport } from "./export.ts";
import { checkPages, type PageInput } from "./pages.ts";
import { failure, type Result, success, validHash } from "./result.ts";
import { recordHash, stateDirectory } from "./state.ts";

const usage = [
  "bun skills/foerdersuche/scripts/suche.ts export --ebene bund|land|eu --gebiet <key> --berechtigt verband_vereinigung --bereich a,b [--max 25] [--nach <id>] [--datei <zip>]",
  "bun skills/foerdersuche/scripts/suche.ts export merken --id <id> --hash <hash>",
  "bun skills/foerdersuche/scripts/suche.ts seiten < Seiten.json",
  "Setze ZUWENDUNG_SUCHE_DIR auf einen Ordner außerhalb eines Git-Checkouts. Seiten.json enthält [{id,url,hash}], beim ersten Abruf ist hash null. Ausgabe: ein JSON-Objekt je Zeile und Seite.",
].join("\n");

type Command =
  | { kind: "export"; filter: ExportFilter; file: string | undefined }
  | { kind: "remember"; id: string; hash: string }
  | { kind: "pages" };

function flags(args: string[], allowed: string[]) {
  const values = new Map<string, string>();
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i];
    const value = args[i + 1];
    if (
      !key ||
      !allowed.includes(key) ||
      !value?.trim() ||
      value.startsWith("--") ||
      values.has(key)
    ) {
      return null;
    }
    values.set(key, value);
  }
  return values;
}

function parseArgs(args: string[]): Result<Command> {
  const [command, subcommand] = args;
  if (command === "seiten" && args.length === 1) return success({ kind: "pages" });
  if (command === "export" && subcommand === "merken") {
    const options = flags(args.slice(2), ["--id", "--hash"]);
    const id = options?.get("--id");
    const digest = options?.get("--hash");
    return id &&
      /^FDB\/Content\/DE\/Foerderprogramm\/(?:Bund|Land|EU)\/[\w./-]{1,65535}$/.test(id) &&
      validHash(digest)
      ? success({ kind: "remember", id, hash: digest })
      : failure("Gib Kennung und Hash aus der Exportausgabe an.");
  }
  if (command !== "export") return failure("Unbekannter Befehl.");
  const options = flags(args.slice(1), [
    "--ebene",
    "--gebiet",
    "--berechtigt",
    "--bereich",
    "--max",
    "--nach",
    "--datei",
  ]);
  const ebene = options?.get("--ebene");
  const gebiet = category(options?.get("--gebiet") ?? "");
  const berechtigt = category(options?.get("--berechtigt") ?? "");
  const bereiche = (options?.get("--bereich") ?? "").split(",").map(category);
  const maxInput = options?.get("--max") ?? "25";
  const max = Number(maxInput);
  const keys = [gebiet, berechtigt, ...bereiche];
  if (
    (ebene !== "bund" && ebene !== "land" && ebene !== "eu") ||
    keys.some((key) => !/^[a-z0-9_]+$/.test(key)) ||
    !/^\d+$/.test(maxInput) ||
    max < 1 ||
    max > 25
  )
    return failure("Exportfilter sind unvollständig oder ungültig. --max liegt zwischen 1 und 25.");
  return success({
    kind: "export",
    filter: { ebene, gebiet, berechtigt, bereiche, max, nach: options?.get("--nach") },
    file: options?.get("--datei"),
  });
}

/** The app stores up to 2,048 typed characters, each percent-encoded as up to nine. */
const maxAddress = 9 * 2048;

async function loadPages(): Promise<Result<PageInput[]>> {
  const limit = 4 * 1024 * 1024;
  try {
    const reader = Bun.stdin.stream().getReader();
    const decoder = new TextDecoder();
    let raw = "";
    let bytes = 0;
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.length;
      if (bytes > limit) {
        await reader.cancel();
        return failure("Die Seitenliste auf stdin ist zu groß.");
      }
      raw += decoder.decode(chunk.value, { stream: true });
    }
    const items: unknown = JSON.parse(raw + decoder.decode());
    if (
      Array.isArray(items) &&
      items.length <= 100 &&
      items.every(
        (item: unknown) =>
          typeof item === "object" &&
          item !== null &&
          "id" in item &&
          typeof item.id === "string" &&
          item.id.length > 0 &&
          item.id.length <= 200 &&
          "url" in item &&
          typeof item.url === "string" &&
          item.url.length > 0 &&
          item.url.length <= maxAddress &&
          "hash" in item &&
          (item.hash === null || validHash(item.hash)),
      )
    )
      return success(items);
  } catch {
    return failure("Lies die Seitenliste als gültiges JSON von stdin ein.");
  }
  return failure("Gib höchstens 100 Seiten mit Kennung, Adresse und Hash oder null an.");
}

async function run(command: Command, folder: string): Promise<Result<unknown> | null> {
  if (command.kind === "remember") {
    const saved = await recordHash(folder, command.id, command.hash);
    return saved.error !== undefined
      ? saved
      : success({ gespeichert: command.id, hash: command.hash });
  }
  if (command.kind === "pages") {
    const items = await loadPages();
    if (items.error !== undefined) return items;
    // One line per page, so an interrupted run keeps the finished results.
    await checkPages(items.value, folder, {
      report: (result) => console.log(JSON.stringify(result)),
    });
    return null;
  }
  const bytes = await loadExport(folder, command.file);
  return bytes.error !== undefined ? bytes : listExport(bytes.value, folder, command.filter);
}

async function main(args: string[]) {
  if (args.length === 1 && ["--help", "-h"].includes(args[0] ?? "")) {
    console.log(JSON.stringify({ verwendung: usage }));
    return;
  }
  const command = parseArgs(args);
  if (command.error !== undefined) {
    console.log(JSON.stringify({ fehler: command.error, verwendung: usage }));
    process.exitCode = 1;
    return;
  }
  const state = await stateDirectory(Bun.env.ZUWENDUNG_SUCHE_DIR);
  const result = state.error !== undefined ? state : await run(command.value, state.value);
  if (!result) return;
  if (result.error !== undefined) {
    console.log(JSON.stringify({ fehler: result.error }));
    process.exitCode = 1;
  } else console.log(JSON.stringify(result.value));
}

if (import.meta.main) await main(Bun.argv.slice(2));

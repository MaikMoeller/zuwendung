import { inflateRawSync } from "node:zlib";
import { failure, type Result, success } from "./result.ts";

export const maxArchive = 48 * 1024 * 1024;
const maxEntry = 2 * 1024 * 1024;
const maxTotal = 256 * 1024 * 1024;
const maxEntries = 20_000;
const utf8 = new TextDecoder("utf-8", { fatal: true });

type Entry = {
  path: string;
  size: number;
  compressed: number;
  offset: number;
  method: number;
  flags: number;
  crc: number;
};

const directoryEnd = (bytes: Buffer) => {
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (
      bytes.readUInt32LE(i) === 0x06054b50 &&
      i + 22 + bytes.readUInt16LE(i + 20) === bytes.length
    ) {
      return i;
    }
  }
  return -1;
};

function directory(bytes: Buffer): Result<{ entries: Entry[]; start: number }> {
  const end = directoryEnd(bytes);
  if (end < 0) return failure("ZIP-Verzeichnis fehlt.");
  const start = bytes.readUInt32LE(end + 16);
  const count = bytes.readUInt16LE(end + 10);
  if (
    bytes.readUInt32LE(end + 4) !== 0 ||
    bytes.readUInt16LE(end + 8) !== count ||
    start + bytes.readUInt32LE(end + 12) !== end ||
    count > maxEntries
  ) {
    return failure("ZIP-Verzeichnis ist ungültig oder zu groß.");
  }
  const entries: Entry[] = [];
  const paths = new Set<string>();
  let total = 0;
  let cursor = start;
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > end || bytes.readUInt32LE(cursor) !== 0x02014b50) {
      return failure("ZIP-Verzeichniseintrag ist ungültig.");
    }
    const nameSize = bytes.readUInt16LE(cursor + 28);
    const next =
      cursor + 46 + nameSize + bytes.readUInt16LE(cursor + 30) + bytes.readUInt16LE(cursor + 32);
    if (nameSize === 0 || next > end || bytes.readUInt16LE(cursor + 34) !== 0) {
      return failure("ZIP-Verzeichniseintrag ist unvollständig.");
    }
    const entry = {
      path: utf8.decode(bytes.subarray(cursor + 46, cursor + 46 + nameSize)),
      size: bytes.readUInt32LE(cursor + 24),
      compressed: bytes.readUInt32LE(cursor + 20),
      offset: bytes.readUInt32LE(cursor + 42),
      method: bytes.readUInt16LE(cursor + 10),
      flags: bytes.readUInt16LE(cursor + 8),
      crc: bytes.readUInt32LE(cursor + 16),
    };
    total += entry.size;
    if (entry.size > maxEntry || entry.compressed > maxEntry || total > maxTotal) {
      return failure("ZIP überschreitet die Entpackgrenze.");
    }
    if (
      paths.has(entry.path) ||
      (entry.flags & ~0x080e) !== 0 ||
      ![0, 8].includes(entry.method) ||
      entry.offset + 30 + entry.compressed > start
    ) {
      return failure("ZIP enthält einen ungültigen oder nicht unterstützten Eintrag.");
    }
    paths.add(entry.path);
    entries.push(entry);
    cursor = next;
  }
  return cursor === end
    ? success({ entries, start })
    : failure("ZIP-Verzeichnis hat unerwartete Daten.");
}

function contents(
  bytes: Buffer,
  entry: Entry,
  start: number,
  extract: boolean,
): Result<Buffer | null> {
  const p = entry.offset;
  if (
    bytes.readUInt32LE(p) !== 0x04034b50 ||
    entry.flags !== bytes.readUInt16LE(p + 6) ||
    entry.method !== bytes.readUInt16LE(p + 8)
  )
    return failure("ZIP-Dateikopf ist ungültig.");
  const nameEnd = p + 30 + bytes.readUInt16LE(p + 26);
  const data = nameEnd + bytes.readUInt16LE(p + 28);
  if (
    data + entry.compressed > start ||
    entry.path !== utf8.decode(bytes.subarray(p + 30, nameEnd))
  ) {
    return failure("ZIP-Dateikopf stimmt nicht mit dem Verzeichnis überein.");
  }
  if (!extract) return success(null);
  const compressed = bytes.subarray(data, data + entry.compressed);
  const output =
    entry.method === 0
      ? compressed
      : inflateRawSync(compressed, { maxOutputLength: Math.max(1, entry.size) });
  return output.length === entry.size && Bun.hash.crc32(output) === entry.crc
    ? success(output)
    : failure("ZIP-Prüfsumme oder Dateigröße stimmt nicht.");
}

export function readZip(
  bytes: Buffer,
  select: (path: string) => boolean,
): Result<Map<string, Buffer>> {
  if (bytes.length > maxArchive) return failure("ZIP-Datei ist zu groß.");
  try {
    const index = directory(bytes);
    if (index.error !== undefined) return index;
    const files = new Map<string, Buffer>();
    for (const entry of index.value.entries) {
      const file = contents(bytes, entry, index.value.start, select(entry.path));
      if (file.error !== undefined) return file;
      if (file.value) files.set(entry.path, file.value);
    }
    return success(files);
  } catch {
    return failure("ZIP-Datei ist beschädigt.");
  }
}

import { inflateRawSync } from "node:zlib";
import { maxFileBytes } from "@zuwendung/foerderung";

const types = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;

// Read the ZIP directory without extracting arbitrary entries or paths.
const office = (bytes: Buffer, ext: "docx" | "xlsx") => {
  const entry = ext === "docx" ? "word/document.xml" : "xl/workbook.xml";
  const xmlType =
    ext === "docx" ? "wordprocessingml.document.main+xml" : "spreadsheetml.sheet.main+xml";
  const end = bytes.length - 22;
  if (end < 0 || bytes.readUInt32LE(end) !== 0x06054b50 || bytes.readUInt32LE(end + 4) !== 0)
    return false;
  const count = bytes.readUInt16LE(end + 10);
  const start = bytes.readUInt32LE(end + 16);
  if (count !== bytes.readUInt16LE(end + 8) || start + bytes.readUInt32LE(end + 12) !== end)
    return false;
  // let: ZIP central directory records have variable lengths.
  let offset = start;
  const found = new Map<string, string>();
  // let: bound the directory walk to the declared number of records.
  for (let index = 0; index < count; index++) {
    if (offset + 46 > end || bytes.readUInt32LE(offset) !== 0x02014b50) return false;
    const length = bytes.readUInt16LE(offset + 28);
    const next =
      offset + 46 + length + bytes.readUInt16LE(offset + 30) + bytes.readUInt16LE(offset + 32);
    if (next > end) return false;
    const name = bytes.toString("utf8", offset + 46, offset + 46 + length);
    if (name === entry || name === "[Content_Types].xml") {
      const flags = bytes.readUInt16LE(offset + 8);
      const method = bytes.readUInt16LE(offset + 10);
      const compressed = bytes.readUInt32LE(offset + 20);
      const size = bytes.readUInt32LE(offset + 24);
      const local = bytes.readUInt32LE(offset + 42);
      if (
        found.has(name) ||
        flags & 1 ||
        size > maxFileBytes ||
        local + 30 > start ||
        bytes.readUInt32LE(local) !== 0x04034b50 ||
        bytes.readUInt16LE(local + 8) !== method
      )
        return false;
      const nameStart = local + 30;
      const nameEnd = nameStart + bytes.readUInt16LE(local + 26);
      const data = nameEnd + bytes.readUInt16LE(local + 28);
      if (data + compressed > start || bytes.toString("utf8", nameStart, nameEnd) !== name)
        return false;
      const raw = bytes.subarray(data, data + compressed);
      const xml =
        method === 0
          ? raw
          : method === 8
            ? inflateRawSync(raw, { maxOutputLength: maxFileBytes })
            : null;
      if (!xml || xml.length !== size) return false;
      found.set(name, xml.toString("utf8"));
    }
    offset = next;
  }
  const main = found.get(entry) ?? "";
  const manifest = found.get("[Content_Types].xml") ?? "";
  return (
    offset === end &&
    manifest.includes("<Types") &&
    manifest.includes(xmlType) &&
    (ext === "docx" ? /<(?:[\w.-]+:)?document\b/.test(main) : /<(?:[\w.-]+:)?workbook\b/.test(main))
  );
};

// Walk the segments by their length. Only a real frame before the scan makes this an image.
const jpeg = (bytes: Buffer) => {
  if (bytes.length < 20 || !bytes.subarray(0, 2).equals(Buffer.from("ffd8", "hex"))) return false;
  // let: JPEG segments have variable lengths.
  let offset = 2;
  // let: the frame header may follow any number of other segments.
  let components: number[] = [];
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
    const marker = bytes.readUInt8(offset + 1);
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    const next = offset + 2 + bytes.readUInt16BE(offset + 2);
    if (marker < 0xc0 || next < offset + 4 || next > bytes.length) return false;
    // Phones append their own data after the end marker.
    const length = next - offset - 2;
    if (marker === 0xda) {
      if (length < 8) return false;
      const scans = bytes.readUInt8(offset + 4);
      const known = Array.from({ length: scans }, (_, index) => offset + 5 + 2 * index).every(
        (position) => position < next && components.includes(bytes.readUInt8(position)),
      );
      const end = bytes.indexOf(Buffer.from("ffd9", "hex"), next);
      return known && scans > 0 && length === 6 + 2 * scans && end > next;
    }
    if (marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (length < 11) return false;
      const parts = bytes.readUInt8(offset + 9);
      const precision = bytes.readUInt8(offset + 4);
      if (!precision || !parts || length !== 8 + 3 * parts || !bytes.readUInt16BE(offset + 7))
        return false;
      components = Array.from({ length: parts }, (_, index) =>
        bytes.readUInt8(offset + 10 + 3 * index),
      );
    }
    offset = next;
  }
  return false;
};

const matches = (ext: keyof typeof types, bytes: Buffer) => {
  switch (ext) {
    case "pdf":
      return (
        /^%PDF-\d\.\d\s/.test(bytes.toString("latin1", 0, 10)) &&
        /startxref\s+\d+\s+%%EOF\s*$/.test(bytes.subarray(-1024).toString("latin1"))
      );
    case "png":
      return (
        bytes.length >= 45 &&
        bytes.subarray(0, 16).equals(Buffer.from("89504e470d0a1a0a0000000d49484452", "hex")) &&
        bytes.subarray(-12).equals(Buffer.from("0000000049454e44ae426082", "hex"))
      );
    case "jpeg":
    case "jpg":
      return jpeg(bytes);
    case "docx":
    case "xlsx":
      try {
        return office(bytes, ext);
      } catch {
        return false;
      }
  }
};

export const inspectFile = (name: string, content: Buffer) => {
  if (
    !name.trim() ||
    name.length > 200 ||
    /[/\\:\p{Cc}\p{Cf}]/u.test(name) ||
    /%(?:0a|0d|00|2f|5c)|=\?/i.test(name) ||
    content.length > maxFileBytes
  )
    return null;
  const ext = name.split(".").length > 1 ? name.split(".").at(-1)?.toLowerCase() : undefined;
  if (!ext || !Object.hasOwn(types, ext) || !matches(ext as keyof typeof types, content))
    return null;
  return { name, type: types[ext as keyof typeof types], content };
};

export const fileMetadata = <
  T extends { id: string; name: string; type: string; content: Buffer; validUntil: string | null },
>({
  id,
  name,
  type,
  content,
  validUntil,
}: T) => ({ id, name, type, size: content.length, validUntil });

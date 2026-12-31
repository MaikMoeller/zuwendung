import { PDFDocument, type PDFFont, PDFHexString, StandardFonts } from "pdf-lib";

export const euro = (cents: number) => {
  const digits = String(Math.abs(cents)).padStart(3, "0");
  return `${cents < 0 ? "-" : ""}${digits.slice(0, -2)},${digits.slice(-2)} €`;
};

/** A paragraph, or a label with values in right-aligned columns. */
export type Paragraph = string | { label: string; values: string[] };

const size = 11;
const left = 40;
const right = 555;
const columnWidth = 81;

// Break at the last space; only a word wider than the line is split.
const wrap = (line: string, widthOf: (character: string) => number, max: number) => {
  const characters = [...line];
  const parts: string[] = [];
  // let: first character of the current line, moved in one pass over long texts.
  let start = 0;
  // let: last space seen, the preferred place to break.
  let space = -1;
  // let: running width, so long texts are not measured again for every character.
  let width = 0;
  for (const [index, character] of characters.entries()) {
    if (character === " ") space = index;
    width += widthOf(character);
    if (width <= max || index === start) continue;
    const end = space > start ? space : index;
    parts.push(characters.slice(start, end).join(""));
    start = space > start ? space + 1 : index;
    width = characters.slice(start, index + 1).reduce((sum, next) => sum + widthOf(next), 0);
  }
  return [...parts, characters.slice(start).join("")];
};

/**
 * Encodes every different character once. pdf-lib pads each single one again, which was a quarter
 * of the time for a long draft. The bytes stay the same.
 */
const cacheEncoding = (font: PDFFont) => {
  const encode = font.encodeText.bind(font);
  const codes = new Map<string, string>();
  const codeOf = (character: string) => {
    const code = codes.get(character) ?? encode(character).asString();
    codes.set(character, code);
    return code;
  };
  font.encodeText = (text) => PDFHexString.of(Array.from(text, codeOf).join(""));
};

const splitLines = (text: string) => text.split(/\r\n|\r|\n/);

/** The same input always gives the same bytes. */
export const renderPdf = async (title: string, paragraphs: Paragraph[]) => {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  cacheEncoding(font);
  const lines = paragraphs.flatMap((paragraph) =>
    (typeof paragraph === "string" ? splitLines(paragraph) : splitLines(paragraph.label)).map(
      (text, index) => ({
        text,
        values: typeof paragraph === "string" || index ? [] : paragraph.values,
        columns: typeof paragraph === "string" ? 0 : paragraph.values.length,
      }),
    ),
  );
  const supported = new Set(font.getCharacterSet());
  const unsupported = new Set<string>();
  for (const { text, values } of lines)
    for (const character of [text, ...values].join(""))
      if (!supported.has(character.codePointAt(0) ?? 0)) unsupported.add(character);
  if (unsupported.size) return { unsupported: [...unsupported], pdf: null };

  // Fixed metadata, A4 and line wrapping follow Soll's PDF writer.
  doc.setCreator("Zuwendung");
  doc.setProducer("Zuwendung");
  doc.setTitle(title);
  doc.setCreationDate(new Date(0));
  doc.setModificationDate(new Date(0));
  const cursor = { page: doc.addPage([595.28, 841.89]), y: 800 };
  const draw = (line: string, values: string[]) => {
    if (cursor.y < 40) {
      cursor.page = doc.addPage([595.28, 841.89]);
      cursor.y = 800;
    }
    cursor.page.drawText(line, { x: left, y: cursor.y, font, size });
    for (const [index, value] of values.entries()) {
      const edge = right - (values.length - 1 - index) * columnWidth;
      const x = edge - font.widthOfTextAtSize(value, size);
      cursor.page.drawText(value, { x, y: cursor.y, font, size });
    }
    cursor.y -= 15;
  };
  const widths = new Map<string, number>();
  const widthOf = (character: string) => {
    const width = widths.get(character) ?? font.widthOfTextAtSize(character, size);
    widths.set(character, width);
    return width;
  };
  for (const { text, values, columns } of lines)
    for (const [index, part] of wrap(text, widthOf, right - left - columns * columnWidth).entries())
      draw(part, index ? [] : values);
  return { unsupported: [], pdf: Buffer.from(await doc.save()) };
};

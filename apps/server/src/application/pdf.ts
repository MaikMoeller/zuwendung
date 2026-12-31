import type { Application } from "@zuwendung/foerderung";
import { PDFDocument, StandardFonts } from "pdf-lib";

type Identity = { club: string; name: string; giver: string | null };
const labels = {
  ausgabe: "Ausgabe",
  foerderung: "Förderung",
  eigenmittel: "Eigenmittel",
  drittmittel: "Drittmittel",
};
const euro = (cents: number) => {
  const digits = String(cents).padStart(3, "0");
  return `${digits.slice(0, -2)},${digits.slice(-2)} €`;
};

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

export const renderApplication = async (
  { club, name, giver }: Identity,
  application: Application,
) => {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const paragraphs = [
    club,
    name,
    `Fördergeber: ${giver ?? "unklar"}`,
    "",
    ...application.texts.flatMap(({ heading, text }) => [heading, text, ""]),
    "Kostenplan",
    ...application.cost.items.map(
      ({ kind, label, cents }) => `${labels[kind]}: ${label}  ${euro(cents)}`,
    ),
    ...(application.cost.waived ? ["Der Förderer verlangt keinen Kostenplan."] : []),
  ];
  const lines = paragraphs.flatMap((paragraph) => paragraph.split(/\r\n|\r|\n/));
  const supported = new Set(font.getCharacterSet());
  const unsupported = new Set<string>();
  for (const line of lines)
    for (const character of line)
      if (!supported.has(character.codePointAt(0) ?? 0)) unsupported.add(character);
  if (unsupported.size) return { unsupported: [...unsupported], pdf: null };

  // Fixed metadata, A4 and line wrapping follow Soll's PDF writer.
  doc.setCreator("Zuwendung");
  doc.setProducer("Zuwendung");
  doc.setTitle(name);
  doc.setCreationDate(new Date(0));
  doc.setModificationDate(new Date(0));
  const cursor = { page: doc.addPage([595.28, 841.89]), y: 800 };
  const draw = (line: string) => {
    if (cursor.y < 40) {
      cursor.page = doc.addPage([595.28, 841.89]);
      cursor.y = 800;
    }
    cursor.page.drawText(line, { x: 40, y: cursor.y, font, size: 11 });
    cursor.y -= 15;
  };
  const widths = new Map<string, number>();
  const widthOf = (character: string) => {
    const width = widths.get(character) ?? font.widthOfTextAtSize(character, 11);
    widths.set(character, width);
    return width;
  };
  for (const line of lines) for (const part of wrap(line, widthOf, 515)) draw(part);
  return { unsupported: [], pdf: Buffer.from(await doc.save()) };
};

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
  for (const line of lines) {
    // let: move the accumulated line to the page whenever the next glyph would overflow.
    let part = "";
    for (const character of line) {
      if (font.widthOfTextAtSize(part + character, 11) > 515) {
        draw(part);
        part = "";
      }
      part += character;
    }
    draw(part);
  }
  return { unsupported: [], pdf: Buffer.from(await doc.save()) };
};

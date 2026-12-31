const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  auml: "ä",
  ouml: "ö",
  uuml: "ü",
  Auml: "Ä",
  Ouml: "Ö",
  Uuml: "Ü",
  szlig: "ß",
  ndash: "–",
  mdash: "—",
  ldquo: "“",
  rdquo: "”",
  bdquo: "„",
  shy: "",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z][a-z\d]*);/gi, (whole, entity: string) => {
    if (!entity.startsWith("#")) {
      return Object.hasOwn(entities, entity) ? (entities[entity] ?? whole) : whole;
    }
    const hexadecimal = entity[1]?.toLowerCase() === "x";
    const point = Number.parseInt(entity.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10);
    return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
      ? String.fromCodePoint(point)
      : "\ufffd";
  });
}

// Only elements whose end tag is mandatory: removing one with an omitted end tag swallows what follows.
const hidden = "title,script,style,noscript,template,svg,canvas,iframe";
const blocks =
  "address,article,aside,blockquote,br,dd,div,dl,dt,fieldset,figcaption,figure,footer,form,h1,h2,h3,h4,h5,h6,header,hr,li,main,nav,ol,p,pre,section,table,td,th,tr,ul";

export const normalizeText = (text: string) => text.replace(/\s+/gu, " ").trim();

export function htmlText(html: string): string {
  const visible = new HTMLRewriter()
    .on(hidden, {
      element(element) {
        element.remove();
      },
    })
    .on(blocks, {
      element(element) {
        element.before(" ");
        if (element.canHaveContent) {
          element.onEndTag((tag) => {
            tag.after(" ");
          });
        }
      },
    })
    .transform(html);
  const chunks: string[] = [];
  new HTMLRewriter()
    .onDocument({
      text(chunk) {
        chunks.push(chunk.text);
      },
    })
    .transform(visible);
  return normalizeText(decodeEntities(chunks.join("")));
}

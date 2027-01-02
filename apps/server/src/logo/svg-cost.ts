/** One element with everything that decides how often the browser draws it. */
export type Node = {
  name: string;
  id: string | undefined;
  classes: string[];
  /** Its own effort, from the length of its source */
  weight: number;
  children: Node[];
  /** Target of `href` */
  link: string | undefined;
  references: Reference[];
};
/** An inherited reference counts again for everything inside the element. */
type Reference = { id: string; inherited: boolean };
type Sheet = Map<string, Reference[]>;

/** Well above any plain file of the allowed size, well below what a browser notices. */
export const maxCost = 100_000;
/** A wide blur takes the browser up to 0.1 s, so about a dozen of them are the limit. */
const slowSteps = new Set(["feGaussianBlur", "feDropShadow"]);
const slowStepWeight = 8000;
const filterStepWeight = 200;
const sourcePerStep = 50;
/** Written characters are drawn one by one. */
const lettersPerStep = 10;
const maxLinks = 30;

const once = new Set(["clip-path", "mask", "filter"]);

const readReferences = (property: string, value: string): Reference[] =>
  [...value.matchAll(/url\(\s*["']?#([^\s"'()<>]+)/gi)].map((found) => ({
    id: found[1] ?? "",
    inherited: !once.has(property.trim().toLowerCase()),
  }));

const readDeclarations = (text: string) =>
  text.split(";").flatMap((part) => readReferences(part.split(":")[0] ?? "", part));

export const textWeight = (characters: number) => characters / lettersPerStep;

const stepWeight = (name: string) => {
  if (slowSteps.has(name)) return slowStepWeight;
  return name.startsWith("fe") ? filterStepWeight : 0;
};

export const createNode = (
  name: string,
  attributes: Map<string, string>,
  characters: number,
): Node => ({
  name,
  id: attributes.get("id"),
  classes: (attributes.get("class") ?? "").split(/\s+/),
  weight: 1 + characters / sourcePerStep + stepWeight(name),
  children: [],
  link: (attributes.get("href") ?? attributes.get("xlink:href"))?.slice(1),
  references: [...attributes].flatMap(([key, value]) =>
    key === "style" ? readDeclarations(value) : readReferences(key, value),
  ),
});

const classList = /^\.[\w-]+(?:\s*,\s*\.[\w-]+)*$/;

/**
 * Reads which class refers to what. Only needed if the sheet refers to something, and then only
 * plain lists of classes are understood. Returns null for everything else.
 */
export const readSheet = (text: string, sheet: Sheet): boolean => {
  if (!/url\(/i.test(text)) return true;
  // The browser skips comments and strings, so braces in them must not count here.
  const plain = text.replace(/\/\*[\s\S]*?\*\/|"[^"\n\r]*"|'[^'\n\r]*'/g, (part) => {
    if (part.startsWith("/*")) return " ";
    return /[{};]/.test(part) ? '""' : part;
  });
  const rules = plain.split("}");
  if (rules.pop()?.trim()) return false;
  for (const rule of rules) {
    const [selector = "", body, ...more] = rule.split("{");
    if (body === undefined || more.length) return false;
    const references = readDeclarations(body);
    if (!references.length) continue;
    if (!classList.test(selector.trim())) return false;
    for (const name of selector.split(",").map((part) => part.trim().slice(1)))
      sheet.set(name, [...(sheet.get(name) ?? []), ...references]);
  }
  return true;
};

const isGradient = (node: Node) => node.name.endsWith("Gradient");

/**
 * Whether the browser would draw far more than the file contains, because its parts refer to each
 * other. The effort is estimated upwards: a small file can otherwise freeze every page.
 */
export const isTooComplex = (root: Node, nodes: Node[], sheet: Sheet): boolean => {
  const byId = Map.groupBy(nodes, (node) => node.id);
  const known = new Map<string, number>();
  const target = (id: string, links: number): number => {
    const before = known.get(id);
    if (before !== undefined) return before;
    // Stays in place while the target is measured, so a circle never ends up as harmless.
    known.set(id, Number.POSITIVE_INFINITY);
    const found = (byId.get(id) ?? []).filter((node) => !isGradient(node));
    const sum =
      links > maxLinks
        ? Number.POSITIVE_INFINITY
        : found.reduce((total, node) => total + cost(node, links + 1), 0);
    known.set(id, sum);
    return sum;
  };
  const cost = (node: Node, links: number): number => {
    const styled = node.classes.flatMap((name) => sheet.get(name) ?? []);
    // let: grows with every reference whose effort counts for the whole element.
    let inherited = 1;
    // let: grows with every other reference and with every child.
    let added = node.link === undefined ? 0 : target(node.link, links);
    for (const reference of [...node.references, ...styled]) {
      const effort = target(reference.id, links);
      if (reference.inherited) inherited += effort;
      else added += effort;
    }
    // Everything inside a gradient is a stop, its link leads to another gradient.
    for (const child of node.children) added += cost(child, links);
    return (node.weight + added) * inherited;
  };
  return !(cost(root, 0) <= maxCost);
};

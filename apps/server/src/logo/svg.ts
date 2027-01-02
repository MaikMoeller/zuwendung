import { createNode, isTooComplex, type Node, readSheet, textWeight } from "./svg-cost.ts";
import {
  allowedAttributes,
  allowedElements,
  allowedFunctions,
  isPlain,
  svgNamespace,
  xlinkNamespace,
} from "./svg-names.ts";

export const maxLogoBytes = 200 * 1024;
const maxDepth = 200;

type Reason =
  | "too_large"
  | "encoding"
  | "not_svg"
  | "malformed"
  | "doctype"
  | "instruction"
  | "entity"
  | "element"
  | "attribute"
  | "reference"
  | "style"
  | "nested_use"
  | "too_complex";
export type Problem = { reason: Reason; detail?: string };
type Attributes = Map<string, string>;
type State = {
  /** The open elements, outermost first. */
  open: Node[];
  nodes: Node[];
  rooted: boolean;
  /** The text of the open style element. Comments between its parts do not separate them. */
  style: string;
  /** What the classes of all style elements refer to */
  sheet: Parameters<typeof readSheet>[1];
  copied: Set<string>;
  /** Ids of elements that contain or are a copy themselves. */
  copying: Set<string>;
};
type Step = { at: number } | Problem;

const problem = (reason: Reason, detail?: string): Problem =>
  detail ? { reason, detail: detail.slice(0, 60) } : { reason };

const name = "[A-Za-z_][\\w.-]*(?::[A-Za-z_][\\w.-]*)?";
const space = "[ \\t\\r\\n]";
const declaration =
  /^<\?xml\s+version\s*=\s*(["'])1\.0\1(?:\s+encoding\s*=\s*(["'])utf-8\2)?(?:\s+standalone\s*=\s*(["'])(?:yes|no)\3)?\s*\?>/i;
const opening = new RegExp(`<(${name})`, "y");
const closing = new RegExp(`</(${name})${space}*>`, "y");
const tagEnd = new RegExp(`${space}*(/?)>`, "y");
const attribute = new RegExp(`${space}+(${name})${space}*=${space}*(?:"([^"<]*)"|'([^'<]*)')`, "y");
const blank = /^[ \t\r\n]*$/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: XML forbids exactly these.
const forbiddenCharacter = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/;

const matchAt = (pattern: RegExp, text: string, at: number) => {
  pattern.lastIndex = at;
  return pattern.exec(text);
};

const entities = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
]);

const character = (reference: string) => {
  const code = reference.startsWith("x")
    ? Number.parseInt(reference.slice(1), 16)
    : Number.parseInt(reference, 10);
  if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return null;
  const text = String.fromCodePoint(code);
  return forbiddenCharacter.test(text) ? null : text;
};

/** Checks see the text as the browser does, so a reference cannot hide anything. */
const decode = (raw: string): { text: string } | Problem => {
  const [first = "", ...rest] = raw.split("&");
  const parts = [first];
  for (const part of rest) {
    const found = /^(?:#(\d{1,7}|x[\da-fA-F]{1,6})|(\w{1,40}));/.exec(part);
    if (!found) return problem("malformed");
    const text = found[1] ? character(found[1]) : entities.get(found[2] ?? "");
    if (text === undefined) return problem("entity", found[2]);
    if (text === null) return problem("malformed");
    parts.push(text, part.slice(found[0].length));
  }
  return { text: parts.join("") };
};

const ownFragment = /^\s*(["']?)#[^\s"'()<>%]+\1\s*\)/;

/** Styles and attribute values share one syntax. Escapes and rules with @ are never needed. */
const checkStyle = (text: string): Problem | null => {
  const sign = /[\\@]/.exec(text);
  if (sign) return problem("style", sign[0]);
  const parts = text.split("(");
  for (const [index, next] of parts.slice(1).entries()) {
    const before = (parts[index] ?? "").trimEnd().slice(-40);
    const called = /[\w-]*$/.exec(before)?.[0] ?? "";
    if (!allowedFunctions.has(called.toLowerCase())) return problem("style", `${called}(`);
    if (called.toLowerCase() === "url" && !ownFragment.test(next))
      return problem("reference", "url(");
  }
  return null;
};

const checkAttribute = (key: string, value: string): Problem | null => {
  if (key === "xmlns") return value === svgNamespace ? null : problem("attribute", key);
  if (key === "xmlns:xlink") return value === xlinkNamespace ? null : problem("attribute", key);
  // Programs declare prefixes they do not use. Names that do use one are refused.
  if (key.startsWith("xmlns:")) return null;
  if (isPlain(key)) return null;
  if (!allowedAttributes.has(key)) return problem("attribute", key);
  if (key === "href" || key === "xlink:href")
    return /^#[^\s"'()<>\\%]+$/.test(value) ? null : problem("reference", key);
  return checkStyle(value);
};

const readAttributes = (
  text: string,
  start: number,
): { at: number; attributes: Attributes } | Problem => {
  const attributes: Attributes = new Map();
  // let: moves behind each attribute in turn.
  let at = start;
  // let: the attribute at the current position, until none follows.
  for (let found = matchAt(attribute, text, at); found; found = matchAt(attribute, text, at)) {
    const key = found[1] ?? "";
    if (attributes.has(key)) return problem("malformed", key);
    const value = decode(found[2] ?? found[3] ?? "");
    if ("reason" in value) return value;
    const wrong = checkAttribute(key, value.text);
    if (wrong) return wrong;
    attributes.set(key, value.text);
    at += found[0].length;
  }
  return { at, attributes };
};

const noteCopy = (state: State, attributes: Attributes) => {
  for (const key of ["href", "xlink:href"]) {
    const target = attributes.get(key);
    if (target) state.copied.add(target.slice(1));
  }
  for (const { id } of state.open) if (id) state.copying.add(id);
};

const closeElement = (state: State): Problem | null => {
  const closed = state.open.pop();
  if (closed?.name !== "style") return null;
  const wrong = checkStyle(state.style);
  return wrong ?? (readSheet(state.style, state.sheet) ? null : problem("style", "url("));
};

const readOpening = (text: string, start: number, state: State): Step => {
  const found = matchAt(opening, text, start);
  if (!found) return problem(state.rooted ? "malformed" : "not_svg");
  const element = found[1] ?? "";
  if (!state.rooted && element !== "svg") return problem("not_svg");
  if (state.rooted && !state.open.length) return problem("malformed");
  if (!allowedElements.has(element)) return problem("element", element);
  if (state.open.at(-1)?.name === "style") return problem("element", element);
  const read = readAttributes(text, start + found[0].length);
  if ("reason" in read) return read;
  const end = matchAt(tagEnd, text, read.at);
  if (!end || state.open.length >= maxDepth) return problem("malformed", element);
  // Without its namespace the browser shows no picture.
  if (!state.rooted && !read.attributes.has("xmlns")) return problem("not_svg");
  state.rooted = true;
  const node = createNode(element, read.attributes, read.at - start);
  state.open.at(-1)?.children.push(node);
  state.open.push(node);
  state.nodes.push(node);
  if (element === "style") state.style = "";
  if (element === "use") noteCopy(state, read.attributes);
  const wrong = end[1] ? closeElement(state) : null;
  return wrong ?? { at: read.at + end[0].length };
};

const readText = (raw: string, state: State): Problem | null => {
  const parent = state.open.at(-1);
  if (!parent) return blank.test(raw) ? null : problem(state.rooted ? "malformed" : "not_svg");
  if (parent.name === "style") state.style += raw;
  parent.weight += textWeight(raw.length);
  return null;
};

/** Comments and CDATA. Everything else with an exclamation mark belongs to a document type. */
const readMarked = (text: string, start: number, state: State): Step => {
  if (text.startsWith("<!--", start)) {
    const end = text.indexOf("--", start + 4);
    return end >= 0 && text[end + 2] === ">" ? { at: end + 3 } : problem("malformed", "<!--");
  }
  if (!text.startsWith("<![CDATA[", start)) return problem("doctype");
  const end = text.indexOf("]]>", start);
  if (end < 0 || !state.open.length) return problem("malformed", "<![CDATA[");
  return readText(text.slice(start + 9, end), state) ?? { at: end + 3 };
};

const readNext = (text: string, start: number, state: State): Step => {
  if (text[start] !== "<") {
    const next = text.indexOf("<", start);
    const at = next < 0 ? text.length : next;
    const content = decode(text.slice(start, at));
    return "reason" in content ? content : (readText(content.text, state) ?? { at });
  }
  if (text[start + 1] === "?") return problem("instruction");
  if (text[start + 1] === "!") return readMarked(text, start, state);
  if (text[start + 1] !== "/") return readOpening(text, start, state);
  const found = matchAt(closing, text, start);
  if (!found || state.open.at(-1)?.name !== found[1]) return problem("malformed", found?.[1]);
  return closeElement(state) ?? { at: start + found[0].length };
};

const decodeUtf8 = (bytes: Uint8Array) => {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
};

/**
 * Accepts a file only if it consists of known harmless parts. It is never repaired, so what is
 * stored is what was chosen. Returns the first problem or null.
 */
export const checkSvg = (bytes: Uint8Array): Problem | null => {
  if (bytes.byteLength > maxLogoBytes) return problem("too_large");
  const text = decodeUtf8(bytes);
  if (text === null) return problem("encoding");
  if (forbiddenCharacter.test(text)) return problem("malformed");
  const state: State = {
    open: [],
    nodes: [],
    rooted: false,
    style: "",
    sheet: new Map(),
    copied: new Set(),
    copying: new Set(),
  };
  // let: moves behind each piece in turn.
  let at = declaration.exec(text)?.[0].length ?? 0;
  while (at < text.length) {
    const step = readNext(text, at, state);
    if ("reason" in step) return step;
    at = step.at;
  }
  const root = state.nodes[0];
  if (!root) return problem("not_svg");
  if (state.open.length) return problem("malformed");
  // Copies of copies multiply with every level and can freeze the browser on each page.
  const nested = [...state.copied].find((id) => state.copying.has(id));
  if (nested !== undefined) return problem("nested_use", nested);
  return isTooComplex(root, state.nodes, state.sheet) ? problem("too_complex") : null;
};

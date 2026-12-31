import { requestTarget, robotName } from "./network.ts";

type Rule = { path: string; allow: boolean };
type Group = { agents: string[]; rules: Rule[]; delay: number };

export type Robots = { allows: (url: URL) => boolean; delayMs: number };
const maxDelayMs = 10_000;

// Compare octets. Unreserved escapes compare with their literal character, reserved escapes stay encoded.
// Signs that the URL parser or the app encodes in an address count the same in both forms.
function octets(value: string): string {
  return value.replace(/%[\da-f]{2}|[^\x21-\x7e]|[%"'()<>\\^`{|}]/giu, (part) => {
    if (part.length === 3 && part.startsWith("%")) {
      const decoded = String.fromCharCode(Number.parseInt(part.slice(1), 16));
      return /^[\w.~-]$/.test(decoded) ? decoded : part.toUpperCase();
    }
    return Array.from(
      new TextEncoder().encode(part),
      (byte) => `%${byte.toString(16).toUpperCase().padStart(2, "0")}`,
    ).join("");
  });
}

/** Only a dollar sign at the end of a rule is an anchor. Everywhere else it is a plain character. */
const ruleOctets = (value: string) => octets(value).replace(/\$(?!$)/g, "%24");
const targetOctets = (value: string) => octets(value).replaceAll("$", "%24");

function groups(text: string): Group[] {
  const result: Group[] = [];
  let group: Group | undefined;
  let records = false;
  for (const line of text.split(/\r\n|\n|\r/)) {
    const record = line.split("#", 1)[0] ?? "";
    const colon = record.indexOf(":");
    if (colon < 0) continue;
    const field = record.slice(0, colon).trim().toLowerCase();
    const value = record.slice(colon + 1).trim();
    if (field === "user-agent") {
      if (!group || records) {
        group = { agents: [], rules: [], delay: 0 };
        result.push(group);
        records = false;
      }
      group.agents.push((value.split(/[/\s]/, 1)[0] ?? "").toLowerCase());
      continue;
    }
    if (!group) continue;
    if (field === "allow" || field === "disallow") {
      records = true;
      if (value.startsWith("/"))
        group.rules.push({ path: ruleOctets(value), allow: field === "allow" });
    }
    if (field === "crawl-delay" && /^\d+(?:\.\d+)?$/.test(value)) {
      group.delay = Math.max(group.delay, Math.ceil(Number(value) * 1000));
    }
  }
  return result;
}

function matches(path: string, rule: string): boolean {
  const anchored = rule.endsWith("$");
  const parts = (anchored ? rule.slice(0, -1) : rule).split("*");
  const first = parts.shift() ?? "";
  if (!path.startsWith(first)) return false;
  if (parts.length === 0) return !anchored || path === first;
  let end = path.length;
  if (anchored) {
    const last = parts.pop() ?? "";
    if (!path.endsWith(last)) return false;
    end -= last.length;
  }
  let offset = first.length;
  for (const part of parts) {
    if (!part) continue;
    const index = path.indexOf(part, offset);
    if (index < 0 || index + part.length > end) return false;
    offset = index + part.length;
  }
  return offset <= end;
}

export function parseRobots(text: string): Robots {
  const parsed = groups(text);
  const specific = parsed.filter((group) => group.agents.includes(robotName.toLowerCase()));
  const active = specific.length ? specific : parsed.filter((group) => group.agents.includes("*"));
  const rules = active
    .flatMap((group) => group.rules)
    .map((rule) => ({
      ...rule,
      length: rule.path.replace(/%[\da-f]{2}/gi, "_").length,
    }))
    .sort((a, b) => b.length - a.length || Number(b.allow) - Number(a.allow));
  const delayMs = active.reduce((delay, group) => Math.max(delay, group.delay), 0);
  return {
    delayMs: Math.min(delayMs, maxDelayMs),
    allows: (url) => {
      if (delayMs > maxDelayMs) return false;
      // Once per address, a page may bring tens of thousands of rules.
      const target = targetOctets(requestTarget(url));
      return rules.find((rule) => matches(target, rule.path))?.allow ?? true;
    },
  };
}

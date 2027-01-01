export const kinds = [
  "Stiftung",
  "Lotterie",
  "Kommune",
  "Land",
  "Bund",
  "EU",
  "Unternehmen",
  "Sonstiges",
] as const;
export const deadlineStates = ["unklar", "bekannt", "laufend"] as const;
export const amountStates = ["unklar", "bekannt"] as const;

/** The parser accepts signs in a host that no server on the internet can have. */
const realHost = /^[\w.:[\]-]+$/;
export const source = (value: string) => {
  try {
    const url = new URL(value);
    const web = url.protocol === "http:" || url.protocol === "https:";
    return web && !url.username && !url.password && realHost.test(url.host) ? url : null;
  } catch {
    return null;
  }
};

/** Characters a shell would act on, although an address may contain them as they are. */
const shellSigns = /['()$`\\]/g;
/** Both spellings lead to the same page, only the encoded one is safe to pass on. */
export const encodeSigns = (address: string) =>
  address.replace(shellSigns, (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`);

const normalizedSource = (value: string | null) => {
  const url = value && source(value);
  if (!url) return null;
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase().startsWith("utm_")) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return encodeSigns(url.origin + url.pathname.replace(/\/+$/, "") + url.search);
};

type Lead = { name: string; giver: string | null; sourceUrl: string | null };
/** Compares names regardless of case, spacing and the way an umlaut is encoded. */
export const normalize = (value: string) =>
  value.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

export const isDuplicate = (first: Lead, second: Lead) => {
  const url = normalizedSource(first.sourceUrl);
  return (
    (url !== null && url === normalizedSource(second.sourceUrl)) ||
    (first.giver !== null &&
      second.giver !== null &&
      normalize(first.name) === normalize(second.name) &&
      normalize(first.giver) === normalize(second.giver))
  );
};

export const euroToCents = (input: string): number | null => {
  const match = /^(\d+|[1-9]\d{0,2}(?:\.\d{3})+)(?:,(\d{1,2}))?$/.exec(input.trim());
  if (!match?.[1]) return null;
  const cents =
    BigInt(match[1].replace(/\./g, "")) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
  return cents <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(cents) : null;
};

export const berlinDay = (timestamp: number) => {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(timestamp);
  return ["year", "month", "day"]
    .map((type) => parts.find((part) => part.type === type)?.value)
    .join("-");
};

/** Noon of the chosen day, but at least a minute ago, because the clock may run a little fast. */
export const dayTimestamp = (day: string, now: number) => {
  const timestamp = Math.min(Date.parse(`${day}T12:00:00Z`), now - 60_000);
  // In the first minute of the day that would be yesterday, so take its start.
  return berlinDay(timestamp) === day ? timestamp : now - (now % 60_000);
};

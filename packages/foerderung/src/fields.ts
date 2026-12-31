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

export const source = (value: string) => {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password
      ? url
      : null;
  } catch {
    return null;
  }
};

const normalizedSource = (value: string | null) => {
  const url = value && source(value);
  if (!url) return null;
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase().startsWith("utm_")) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return url.origin + url.pathname.replace(/\/+$/, "") + url.search;
};

type Lead = { name: string; giver: string | null; sourceUrl: string | null };
const normalize = (value: string) =>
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

import { activeTab } from "../frame/tab-state.ts";

const owners: Record<string, string> = {
  weg: "weg",
  anschreiben: "weg",
  texte: "texte",
  kostenplan: "kosten",
  fragen: "fragen",
  anlagen: "anlagen",
  zeitraum: "zeitraum",
  zahlen: "zahlen",
  erklaerungen: "zahlen",
  vorschau: "freigabe",
};
const entries = [
  ["text-", "texte"],
  ["question-", "fragen"],
  ["deviation-", "zahlen"],
] as const;

/** The part of the page that a link to an open point leads to */
export const partOf = (href: string) => {
  const id = href.slice(1);
  return owners[id] ?? entries.find(([prefix]) => id.startsWith(prefix))?.[1];
};

export const countOpen = (part: string, hrefs: readonly string[]) =>
  hrefs.filter((href) => partOf(href) === part).length;

/**
 * The part that is open. Without one in the address, large screens show the release, because it reads
 * what is stored and opens no form. Phones show none, there the list of parts is a view of its own.
 * `kept` was the only part before the others came back, for example after an unclear delivery was
 * settled, and stays in view with its message.
 */
export const shownPart = (
  keys: readonly string[],
  search: object,
  { wide, kept }: { wide: boolean; kept?: string | undefined },
) => {
  const first = activeTab(keys, search);
  const named = "bereich" in search && search.bereich === first;
  if (named || keys.length === 1) return first;
  return (
    keys.find((key) => key === kept) ??
    (wide ? (keys.find((key) => key === "freigabe") ?? first) : undefined)
  );
};

/** Open points count first: an approval is only valid without them. */
export const releaseState = (open: number, approved: boolean) =>
  open ? "blocked" : approved ? "approved" : "ready";

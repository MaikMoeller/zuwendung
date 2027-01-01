import type { IconNode } from "@zuwendung/ui";
import {
  Building2,
  Calendar,
  Euro,
  FileText,
  Folder,
  HandHeart,
  House,
  Inbox,
  KeyRound,
  Lightbulb,
  Search,
  Users,
} from "lucide";
import { m } from "../paraglide/messages.js";

export type Area = {
  to:
    | "/"
    | "/treffer"
    | "/akten"
    | "/fristen"
    | "/suche"
    | "/ideen"
    | "/foerdergeber"
    | "/verein"
    | "/vereinsunterlagen"
    | "/zahlungen"
    | "/personen"
    | "/zugaenge";
  label: () => string;
  icon: IconNode;
};

/** The areas in the tab bar of phones and at the top of the sidebar */
export const mainAreas: Area[] = [
  { to: "/", label: m.home, icon: House },
  { to: "/treffer", label: m.leads, icon: Inbox },
  { to: "/akten", label: m.cases, icon: Folder },
  { to: "/fristen", label: m.schedule_title, icon: Calendar },
];

export type AreaGroup = { title: () => string; areas: Area[] };

/** All other areas, in the sidebar and on the page "Mehr" */
export const areaGroups: AreaGroup[] = [
  {
    title: m.group_find,
    areas: [
      { to: "/suche", label: m.search_title, icon: Search },
      { to: "/ideen", label: m.ideas_title, icon: Lightbulb },
      { to: "/foerdergeber", label: m.givers_title, icon: HandHeart },
    ],
  },
  {
    title: m.group_club,
    areas: [
      { to: "/verein", label: m.club_data, icon: Building2 },
      { to: "/vereinsunterlagen", label: m.library_title, icon: FileText },
      { to: "/zahlungen", label: m.payments_nav, icon: Euro },
    ],
  },
  {
    title: m.group_admin,
    areas: [
      { to: "/personen", label: m.members, icon: Users },
      { to: "/zugaenge", label: m.access_title, icon: KeyRound },
    ],
  },
];

type Back = { to: string; label: () => string };
const more: Back = { to: "/mehr", label: m.more };

/** Pages whose parts are views of their own on phones, so the way back leads to their overview. */
const overviews: Record<string, () => string> = {
  antrag: m.application_page,
  bericht: m.report_page,
};

/** Where the link back of a page leads on phones. Null for the pages of the tab bar. */
export const backOf = (path: string, search: object = {}): Back | null => {
  const [area, id, part] = path.split("/").filter(Boolean);
  if (!area || area === "mehr") return null;
  const own = `/${area}`;
  const main = mainAreas.find(({ to }) => to === own);
  const overview = area === "akten" && part && overviews[part];
  if (overview && "bereich" in search) return { to: path, label: overview };
  if (area === "akten" && id && part) return { to: `${own}/${id}`, label: m.case_record };
  if (main) return id ? main : null;
  const other = areaGroups.flatMap(({ areas }) => areas).find(({ to }) => to === own);
  return other && id ? other : more;
};

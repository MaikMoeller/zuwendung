import type { Application } from "@zuwendung/foerderung";
import { euro, renderPdf } from "../dispatch/pdf.ts";

type Identity = { club: string; name: string; giver: string | null };
const labels = {
  ausgabe: "Ausgabe",
  foerderung: "Förderung",
  eigenmittel: "Eigenmittel",
  drittmittel: "Drittmittel",
};

export const renderApplication = async (
  { club, name, giver }: Identity,
  application: Application,
) => {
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
  return renderPdf(name, paragraphs);
};

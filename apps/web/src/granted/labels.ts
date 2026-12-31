import { m } from "../paraglide/messages.js";
import type { ObligationKind } from "./types.ts";

export const kindLabels: Record<ObligationKind, () => string> = {
  zwischenbericht: m.kind_interim_report,
  abschlussbericht: m.kind_final_report,
  verwendungsnachweis: m.kind_proof_of_use,
  sonstiges: m.kind_other,
};

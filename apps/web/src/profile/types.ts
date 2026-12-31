import type { ProfileField } from "../../../../packages/foerderung/src/fit.ts";
import type { History } from "../funding.ts";

export type FieldState = { field: ProfileField; text: string; released: boolean; version: number };
export type Profile = {
  history: History[];
  version: number;
  fields: FieldState[];
  pendingPurposes: { text: string; version: number };
  purposesRegisteredOn: string | null;
  proofs: { id: string; name: string; validUntil: string | null }[];
};

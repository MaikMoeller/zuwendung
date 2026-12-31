import { eurosLabel } from "./funding.ts";

/** Amounts of bookings and remainders can be negative. */
export const moneyLabel = (cents: number) =>
  cents < 0 ? `-${eurosLabel(-cents)}` : eurosLabel(cents);

import { dateLabel } from "../funding.ts";
import { moneyLabel } from "../money.ts";
import { m } from "../paraglide/messages.js";

type Booked = { number: string; year: number; date: string; name: string; amountCents: number };

/** Enough to tell bookings apart in lists and selections. */
export const expenseLabel = (payment: Booked) =>
  [
    m.payment_name({
      number: payment.number,
      year: String(payment.year),
      date: dateLabel(payment.date),
    }),
    payment.name,
    moneyLabel(Math.abs(payment.amountCents)),
  ]
    .filter(Boolean)
    .join(", ");

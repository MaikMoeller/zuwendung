import { sectionClass } from "@zuwendung/ui";
import type { Element } from "solid-js";
import { ErrorMessage } from "../forms.tsx";
import { dateLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import type { Action } from "./action.ts";

export const Messages = (props: {
  action: { error: () => string; notice: () => string };
  /** Lets the error take the focus */
  errorId?: string;
}) => (
  <>
    <ErrorMessage text={props.action.error()} id={props.errorId} />
    <p role="status">{props.action.notice()}</p>
  </>
);

export const Section = (props: { id: string; title: string; children: Element }) => (
  <section class={sectionClass} aria-labelledby={props.id}>
    <h2 class="font-semibold text-base wrap-anywhere" id={props.id} tabindex={-1}>
      {props.title}
    </h2>
    {props.children}
  </section>
);

export const busyState = (action: Action) => (action.busy() ? "true" : "false");

export const sizeLabel = (bytes: number) => {
  const [unit, value] =
    bytes >= 1_000_000 ? ["MB", bytes / 1_000_000] : ["kB", Math.max(1, bytes / 1000)];
  return `${new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 }).format(value)}\u00a0${unit}`;
};

export const validLabel = (validUntil: string | null) =>
  validUntil ? m.valid_until({ date: dateLabel(validUntil) }) : m.valid_open();

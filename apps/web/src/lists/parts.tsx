import { Link } from "@tanstack/solid-router";
import { Badge, type Tone } from "@zuwendung/ui";
import type { Element } from "solid-js";
import { For, Show } from "solid-js";
import { fitBadges, hasCounts } from "../fit/badges.ts";
import { countsText } from "../fit/counts.ts";
import type { Summary } from "../fit/types.ts";
import { type RecordSummary, statusLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";

export type Group = "treffer" | "akten";

/** A link to a lead or a case */
export const RecordLink = (props: {
  group: Group;
  id: string;
  class: string;
  children: Element;
}) => (
  <Show
    when={props.group === "treffer"}
    fallback={
      <Link to="/akten/$id" params={{ id: props.id }} class={props.class}>
        {props.children}
      </Link>
    }
  >
    <Link to="/treffer/$id" params={{ id: props.id }} class={props.class}>
      {props.children}
    </Link>
  </Show>
);

const statusTone: Record<RecordSummary["status"], Tone> = {
  neu: "neutral",
  verfolgt: "info",
  abgelehnt: "neutral",
  entwurf: "neutral",
  eingereicht: "info",
  bewilligt: "success",
  abgeschlossen: "neutral",
  verworfen: "neutral",
};
export const StatusBadge = (props: { status: RecordSummary["status"] }) => (
  <Badge tone={statusTone[props.status]}>{statusLabel[props.status]()}</Badge>
);

export const FitBadges = (props: { fit: Summary }) => (
  <For each={fitBadges(props.fit)}>
    {(badge) => (
      <Badge tone={badge.tone} icon={badge.icon}>
        {badge.text}
      </Badge>
    )}
  </For>
);

/** Conditions of a project are rated per idea, so their numbers stay next to it. */
export const IdeaCounts = (props: { fit: Summary }) => (
  <For each={props.fit.ideas.filter(hasCounts)} keyed={(idea) => idea.id}>
    {(idea) => (
      <span class="mt-1 block text-muted-foreground text-sm">
        {m.fit_with_idea({ title: idea().title })}: {countsText(idea().counts)}
      </span>
    )}
  </For>
);

import { cn } from "@zuwendung/ui";
import { For } from "solid-js";
import { type CaseStatus, statusLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";

/** A rejected or discarded case has a way of its own, it never was approved. */
const way = (status: CaseStatus): CaseStatus[] => {
  if (status === "abgelehnt") return ["entwurf", "eingereicht", "abgelehnt"];
  if (status === "verworfen") return ["entwurf", "verworfen"];
  return ["entwurf", "eingereicht", "bewilligt", "abgeschlossen"];
};

/** How far a case has come */
export const Progress = (props: { status: CaseStatus }) => {
  const steps = () => way(props.status);
  const current = () => steps().indexOf(props.status);
  return (
    <ol aria-label={m.progress_label()} class="mt-4 flex gap-1">
      <For each={steps()} keyed={(step) => step}>
        {(step, index) => (
          <li
            aria-current={index() === current() ? "step" : undefined}
            class={cn(
              "min-w-0 flex-auto border-t-4 pt-1 text-xs wrap-anywhere",
              index() <= current() ? "border-primary" : "border-border text-muted-foreground",
              index() === current() && "font-semibold",
            )}
          >
            {statusLabel[step()]()}
          </li>
        )}
      </For>
    </ol>
  );
};

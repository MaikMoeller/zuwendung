import type { Element } from "solid-js";
import { Show } from "solid-js";
import { Icon, type IconNode } from "./icon.tsx";

const tones = {
  neutral: "bg-accent-surface text-foreground",
  success: "bg-success-surface text-success",
  warning: "bg-warning-surface text-warning",
  danger: "bg-danger-surface text-danger",
  info: "bg-info-surface text-info",
} as const;
export type Tone = keyof typeof tones;

/** A short state. The text says it, color and icon only support it. */
export const Badge = (props: { tone?: Tone; icon?: IconNode | undefined; children: Element }) => (
  <span
    class={`inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 font-medium text-xs ${tones[props.tone ?? "neutral"]}`}
  >
    <Show when={props.icon}>{(icon) => <Icon icon={icon()} size={14} />}</Show>
    {props.children}
  </span>
);

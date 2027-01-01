import type { IconNode } from "lucide";
import { For } from "solid-js";
import { cn } from "./cn.ts";

export type { IconNode };

/** A lucide icon as data, always decorative: the text or the button next to it carries the name. */
export const Icon = (props: { icon: IconNode; size?: number; class?: string }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={props.size ?? 18}
    height={props.size ?? 18}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.75"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    class={cn("shrink-0", props.class)}
  >
    <For each={props.icon}>
      {([tag, attributes]) => {
        const attrs = attributes as Record<string, string | number>;
        if (tag === "circle") return <circle {...attrs} />;
        if (tag === "rect") return <rect {...attrs} />;
        if (tag === "line") return <line {...attrs} />;
        if (tag === "polyline") return <polyline {...attrs} />;
        if (tag === "polygon") return <polygon {...attrs} />;
        if (tag === "ellipse") return <ellipse {...attrs} />;
        return <path {...attrs} />;
      }}
    </For>
  </svg>
);

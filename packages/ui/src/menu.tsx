import { Ellipsis } from "lucide";
import type { Element } from "solid-js";
import { createSignal, createUniqueId, flush, Show } from "solid-js";
import { Button } from "./button.tsx";
import { Icon } from "./icon.tsx";

/**
 * Rare actions behind a button. Its children are plain buttons and links, reached with Tab. It
 * closes on Escape, after a choice and when the focus or the pointer goes elsewhere.
 */
export const Menu = (props: { label: string; children: Element }) => {
  const id = createUniqueId();
  const [open, setOpen] = createSignal(false);
  let root: HTMLDivElement | undefined;
  const close = (focus: boolean) => {
    setOpen(false);
    flush();
    if (focus) root?.querySelector("button")?.focus();
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only listens to what its buttons do
    <div
      ref={(element) => {
        root = element;
      }}
      class="relative shrink-0"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open()) close(true);
      }}
      onFocusOut={(event) => {
        const next = event.relatedTarget;
        if (open() && !(next instanceof Node && root?.contains(next))) close(false);
      }}
    >
      <Button
        variant="ghost"
        icon
        aria-label={props.label}
        aria-expanded={open() ? "true" : "false"}
        aria-controls={open() ? id : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        <Icon icon={Ellipsis} />
      </Button>
      <Show when={open()}>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: closes after the click on a button */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard clicks the buttons as well */}
        <div
          id={id}
          tabindex={-1}
          class="absolute top-full right-0 z-20 mt-1 grid w-max min-w-48 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-background p-1 shadow-xl"
          onClick={(event) => {
            if (event.target !== event.currentTarget) close(true);
          }}
        >
          {props.children}
        </div>
      </Show>
    </div>
  );
};

/** The classes of an entry in the menu */
export const menuItemClass =
  "flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm hover:bg-accent-surface";

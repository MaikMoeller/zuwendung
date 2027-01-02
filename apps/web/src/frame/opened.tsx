import { Button, Icon, type IconNode } from "@zuwendung/ui";
import { Plus } from "lucide";
import type { Element } from "solid-js";
import { createSignal, flush, Show } from "solid-js";
import { focus, rescueFocus } from "../forms.tsx";

/**
 * A form that opens where its button was. The first field takes the focus, closing gives it back
 * to the button. The form discards what was typed before it calls `close` to cancel.
 */
export const OpenForm = (props: {
  id: string;
  label: string;
  /** The accessible name if the label alone does not say what it is about. Starts with it. */
  name?: string;
  icon?: IconNode;
  variant?: "primary" | "outline" | "ghost";
  /** In the head of a page: beside the title on wide screens, below it on phones */
  head?: boolean;
  /** For messages about what was done here before */
  onOpen?: () => void;
  children: (close: () => void) => Element;
}) => {
  const [open, setOpen] = createSignal(false);
  // let: the element exists only while the form is open.
  let box: HTMLDivElement | undefined;
  const show = () => {
    props.onOpen?.();
    setOpen(true);
    flush();
    box?.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
  };
  const close = () => {
    // Whoever went on in the meantime keeps the focus.
    const inside = box?.contains(document.activeElement);
    setOpen(false);
    if (inside) focus(props.id);
    else rescueFocus(props.id);
  };
  return (
    <Show
      when={open()}
      fallback={
        <div class={props.head ? "w-full md:w-auto" : undefined}>
          <Button
            id={props.id}
            variant={props.variant ?? "outline"}
            aria-label={props.name}
            onClick={show}
          >
            <Icon icon={props.icon ?? Plus} />
            {props.label}
          </Button>
        </div>
      }
    >
      <div
        ref={(element) => {
          box = element;
        }}
        class="grid grid-cols-1 w-full min-w-0 gap-4 rounded-lg border border-border p-4"
      >
        {props.children(close)}
      </div>
    </Show>
  );
};

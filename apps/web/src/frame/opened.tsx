import { Button, Icon, type IconNode } from "@zuwendung/ui";
import { Plus } from "lucide";
import type { Element } from "solid-js";
import { createSignal, flush, Show } from "solid-js";
import { focus } from "../forms.tsx";

/**
 * A form that opens where its button was. The first field takes the focus, closing gives it back
 * to the button. The form discards what was typed before it calls `close` to cancel.
 */
export const OpenForm = (props: {
  id: string;
  label: string;
  icon?: IconNode;
  variant?: "primary" | "outline" | "ghost";
  children: (close: () => void) => Element;
}) => {
  const [open, setOpen] = createSignal(false);
  let box: HTMLDivElement | undefined;
  const show = () => {
    setOpen(true);
    flush();
    box?.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
  };
  const close = () => {
    setOpen(false);
    focus(props.id);
  };
  return (
    <Show
      when={open()}
      fallback={
        <div>
          <Button id={props.id} variant={props.variant ?? "outline"} onClick={show}>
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
        class="grid grid-cols-1 min-w-0 gap-4 rounded-lg border border-border p-4"
      >
        {props.children(close)}
      </div>
    </Show>
  );
};

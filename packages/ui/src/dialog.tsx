import { X } from "lucide";
import type { Element } from "solid-js";
import { createEffect, createUniqueId } from "solid-js";
import { Button } from "./button.tsx";
import { Icon } from "./icon.tsx";

/**
 * A modal on the native <dialog>: the browser keeps the focus inside, closes on Escape and puts the
 * focus back. A sheet from below on phones. A click on the backdrop closes it, but only one that
 * also began there.
 */
export const Dialog = (props: {
  open: boolean;
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: Element;
}) => {
  const id = createUniqueId();
  // let: the element exists only once the dialog is rendered.
  let element: HTMLDialogElement | undefined;
  // let: remembers between two events where the click began.
  let onBackdrop = false;
  createEffect(
    () => props.open,
    (open) => {
      if (open && !element?.open) element?.showModal();
      if (!open && element?.open) element.close();
    },
  );
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the click is on the backdrop, Escape is its key
    <dialog
      ref={(el) => {
        element = el;
      }}
      aria-labelledby={id}
      onClose={() => {
        // The event comes late. By then the dialog may already be open again.
        if (!element?.open) props.onClose();
      }}
      onPointerDown={(event) => {
        onBackdrop = event.target === element;
      }}
      onClick={(event) => {
        if (onBackdrop && event.target === element) element?.close();
        onBackdrop = false;
      }}
      class="mx-auto mt-auto mb-0 max-h-[calc(100dvh-2rem)] w-full max-w-full overflow-y-auto overscroll-contain rounded-t-lg border border-border bg-background text-foreground shadow-xl backdrop:bg-overlay md:m-auto md:w-[28rem] md:rounded-lg"
    >
      <div class="px-4 pt-2 pb-[calc(2rem+env(safe-area-inset-bottom))] md:pb-4">
        <div class="mb-1 flex items-center justify-between gap-2">
          <h2 id={id} class="font-semibold text-base">
            {props.title}
          </h2>
          <Button
            variant="ghost"
            icon
            aria-label={props.closeLabel}
            onClick={() => element?.close()}
          >
            <Icon icon={X} />
          </Button>
        </div>
        {props.children}
      </div>
    </dialog>
  );
};

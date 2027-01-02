import { actionsClass, Button, type IconNode } from "@zuwendung/ui";
import type { Element } from "solid-js";
import { createSignal, createUniqueId, For, flush, Show, untrack } from "solid-js";
import { focus, rescueFocus } from "../forms.tsx";
import { OpenForm } from "../frame/opened.tsx";

/** Closes a form. After saving it hands over what was stored, without it nothing was saved. */
export type Close = (notice?: string) => void;

/** What an action just said, to show it where the form was. */
export const noticeOf = (action: { notice: () => string }) => {
  flush();
  return action.notice();
};

/** A form for something new. The message stays after the form is gone. */
export const NewEntry = (props: {
  id: string;
  label: string;
  icon?: IconNode;
  children: (close: Close) => Element;
}) => {
  // Opening builds the form and clears the last message at the same time.
  const [notice, setNotice] = createSignal("", { ownedWrite: true });
  return (
    <div>
      <OpenForm id={props.id} label={props.label} {...(props.icon && { icon: props.icon })}>
        {(close) => {
          setNotice("");
          return props.children((text = "") => {
            setNotice(text);
            close();
          });
        }}
      </OpenForm>
      <p role="status" class="not-empty:mt-2">
        {notice()}
      </p>
    </div>
  );
};

type EntryForm = {
  /** What the button shows */
  label: string;
  /** What it is called next to others of its kind, contains the label */
  name?: string;
  children: (close: Close) => Element;
};

/**
 * Buttons of an entry, one or more of them open a form in their place. Cancelling gives the focus
 * back to the button, saving to the heading of the entry if there is one.
 */
export const Editable = (props: {
  headingId?: string;
  /** Shows the message, for entries whose list already has a place for it. */
  action?: { setNotice: (text: string) => void };
  before?: Element;
  after?: Element;
  forms: EntryForm[];
}) => {
  const id = createUniqueId();
  const [open, setOpen] = createSignal<number>();
  const [notice, setNotice] = createSignal("");
  // let: the element exists only while a form is open.
  let box: HTMLDivElement | undefined;
  const say = (text: string) => (props.action ?? { setNotice }).setNotice(text);
  const show = (index: number) => {
    say("");
    setOpen(index);
    flush();
    box?.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
  };
  const content = () =>
    untrack(() => {
      const index = open() ?? 0;
      const target = props.headingId;
      return props.forms[index]?.children((text) => {
        // Whoever went on to something else while this was saved keeps the focus there.
        const move = box?.contains(document.activeElement) ? focus : rescueFocus;
        setOpen(undefined);
        if (text) say(text);
        move(text && target ? target : `${id}-${index}`);
      });
    });
  return (
    <>
      <Show
        when={open() !== undefined}
        fallback={
          <div class={actionsClass}>
            {props.before}
            <For each={props.forms} keyed={false}>
              {(form, index) => (
                <Button id={`${id}-${index}`} aria-label={form().name} onClick={() => show(index)}>
                  {form().label}
                </Button>
              )}
            </For>
            {props.after}
          </div>
        }
      >
        <div
          ref={(element) => {
            box = element;
          }}
        >
          {content()}
        </div>
      </Show>
      <Show when={!props.action}>
        <p role="status">{notice()}</p>
      </Show>
    </>
  );
};

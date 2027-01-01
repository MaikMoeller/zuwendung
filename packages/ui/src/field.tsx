import type { JSX } from "@solidjs/web";
import type { Element } from "solid-js";
import { createUniqueId, omit, Show, untrack } from "solid-js";
import { controlClass, errorClass, hintClass } from "./classes.ts";

type Common = {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  id?: string | undefined;
};
type Without<T> = Omit<T, "class" | "id">;
const own = ["label", "hint", "error", "id"] as const;

/** Links a field with its hint and its error for screen readers. */
const link = (props: Common) => {
  const id = untrack(() => props.id) ?? createUniqueId();
  return {
    id,
    describedBy: () =>
      [props.hint && `${id}-hint`, props.error && `${id}-error`].filter(Boolean).join(" ") ||
      undefined,
    invalid: () => (props.error ? "true" : undefined),
  } as const;
};

const Frame = (props: Common & { id: string; children: Element }) => (
  <div class="grid grid-cols-1 min-w-0 gap-1">
    <label for={props.id} class="font-semibold text-sm">
      {props.label}
    </label>
    {props.children}
    <Show when={props.hint}>
      <p id={`${props.id}-hint`} class={hintClass}>
        {props.hint}
      </p>
    </Show>
    <Show when={props.error}>
      <p id={`${props.id}-error`} role="alert" class={errorClass}>
        {props.error}
      </p>
    </Show>
  </div>
);

/** A native select with its label, a hint and an error */
export const SelectField = (
  props: Common & Without<JSX.SelectHTMLAttributes<HTMLSelectElement>> & { children: Element },
) => {
  const { id, describedBy, invalid } = link(props);
  const rest = omit(props, ...own, "children");
  return (
    <Frame label={props.label} hint={props.hint} error={props.error} id={id}>
      <select
        id={id}
        aria-describedby={describedBy()}
        aria-invalid={invalid()}
        class={controlClass}
        {...rest}
      >
        {props.children}
      </select>
    </Frame>
  );
};

/** A text field with its label, a hint and an error */
export const TextField = (props: Common & Without<JSX.InputHTMLAttributes<HTMLInputElement>>) => {
  const { id, describedBy, invalid } = link(props);
  const rest = omit(props, ...own);
  return (
    <Frame label={props.label} hint={props.hint} error={props.error} id={id}>
      <input
        id={id}
        aria-describedby={describedBy()}
        aria-invalid={invalid()}
        class={controlClass}
        {...rest}
      />
    </Frame>
  );
};

/** A field for longer text with its label, a hint and an error */
export const TextAreaField = (
  props: Common & Without<JSX.TextareaHTMLAttributes<HTMLTextAreaElement>>,
) => {
  const { id, describedBy, invalid } = link(props);
  const rest = omit(props, ...own);
  return (
    <Frame label={props.label} hint={props.hint} error={props.error} id={id}>
      <textarea
        id={id}
        aria-describedby={describedBy()}
        aria-invalid={invalid()}
        class={`${controlClass} resize-y`}
        {...rest}
      />
    </Frame>
  );
};

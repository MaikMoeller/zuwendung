import type { JSX } from "@solidjs/web";
import type { Element } from "solid-js";
import { createUniqueId, omit, Show } from "solid-js";

type Props = Omit<JSX.SelectHTMLAttributes<HTMLSelectElement>, "class" | "id"> & {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  children: Element;
};

/** A native select with its label, a hint and an error, linked for screen readers */
export const SelectField = (props: Props) => {
  const id = createUniqueId();
  const rest = omit(props, "label", "hint", "error", "children");
  const describedBy = () =>
    [props.hint && `${id}-hint`, props.error && `${id}-error`].filter(Boolean).join(" ") ||
    undefined;
  return (
    <div class="grid min-w-0 gap-1">
      <label for={id} class="font-semibold text-sm">
        {props.label}
      </label>
      <select
        id={id}
        aria-describedby={describedBy()}
        aria-invalid={props.error ? "true" : undefined}
        class="min-h-11 w-full min-w-0 rounded-md border border-control-border bg-background px-3 text-base text-foreground aria-invalid:border-danger"
        {...rest}
      >
        {props.children}
      </select>
      <Show when={props.hint}>
        <p id={`${id}-hint`} class="text-muted-foreground text-sm">
          {props.hint}
        </p>
      </Show>
      <Show when={props.error}>
        <p id={`${id}-error`} role="alert" class="text-danger text-sm">
          {props.error}
        </p>
      </Show>
    </div>
  );
};

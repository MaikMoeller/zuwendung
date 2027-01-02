import { linkTargetClass, SelectField, TextAreaField, TextField } from "@zuwendung/ui";
import { For, Show } from "solid-js";
import { source } from "../../../../packages/foerderung/src/fields.ts";
import type { Field } from "../antrag/field.ts";

type Common = {
  label: string;
  field: Field<string>;
  hint?: string | undefined;
  error?: string | undefined;
  id?: string;
};
type InputProps = Common & {
  type?: "text" | "date" | "email" | "url" | "tel";
  required?: boolean;
  maxlength?: number;
  inputmode?: "decimal" | "numeric";
};

export const Input = (props: InputProps) => (
  <TextField
    label={props.label}
    hint={props.hint}
    error={props.error}
    id={props.id}
    type={props.type ?? "text"}
    required={props.required}
    maxlength={props.maxlength}
    inputmode={props.inputmode}
    value={props.field.value()}
    onInput={(event) => props.field.set(event.currentTarget.value)}
  />
);

export const Area = (props: Common & { rows?: number; required?: boolean; maxlength: number }) => (
  <TextAreaField
    label={props.label}
    hint={props.hint}
    error={props.error}
    id={props.id}
    rows={props.rows ?? 3}
    required={props.required}
    maxlength={props.maxlength}
    value={props.field.value()}
    onInput={(event) => props.field.set(event.currentTarget.value)}
  />
);

export const Select = (props: Common & { options: readonly (readonly [string, string])[] }) => (
  <SelectField
    label={props.label}
    hint={props.hint}
    error={props.error}
    id={props.id}
    value={props.field.value()}
    onChange={(event) => props.field.set(event.currentTarget.value)}
  >
    <For each={props.options} keyed={([value]) => value}>
      {(option) => <option value={option()[0]}>{option()[1]}</option>}
    </For>
  </SelectField>
);

/** Only web addresses become links, everything else stays text. */
export const ExternalLink = (props: { url: string }) => (
  <Show when={source(props.url)?.href} fallback={<span>{props.url}</span>}>
    {(href) => (
      <a class={linkTargetClass} href={href()} target="_blank" rel="noopener noreferrer">
        {props.url}
      </a>
    )}
  </Show>
);

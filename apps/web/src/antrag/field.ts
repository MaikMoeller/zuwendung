import { createSignal, onCleanup, untrack } from "solid-js";

const sameText = <T>(first: T, second: T) =>
  first === second ||
  (typeof first === "string" && typeof second === "string" && first.trim() === second.trim());

/**
 * Shows the stored value until someone types, and remembers what was stored at that moment.
 * If someone else stores a different value meanwhile, both stay available as a conflict.
 */
export const createField = <T>(
  stored: () => T,
  same: (first: T, second: T) => boolean = sameText,
) => {
  const [edit, setEdit] = createSignal<{ value: T; base: T }>();
  const value = () => {
    const current = edit();
    if (!current) return stored();
    // Typing back the old value is no change, so a newer stored value may show.
    return same(current.value, current.base) && !same(current.base, stored())
      ? stored()
      : current.value;
  };
  const dirty = () => !same(value(), stored());
  return {
    value,
    dirty,
    conflict: () => {
      const current = edit();
      return current !== undefined && dirty() && !same(current.base, stored());
    },
    set: (next: T) => {
      const base = untrack(stored);
      setEdit((current) => ({ value: next, base: current ? current.base : base }));
    },
    /** After saving: show the stored value again, unless something newer was typed meanwhile. */
    settle: (sent: T) =>
      setEdit((current) =>
        current && current.value !== sent ? { value: current.value, base: sent } : undefined,
      ),
    /** Resolve a conflict in favor of what was typed. */
    keep: () => {
      const base = untrack(stored);
      setEdit((current) => current && { value: current.value, base });
    },
    discard: () => setEdit(undefined),
  };
};
export type Field<T> = ReturnType<typeof createField<T>>;
export type Input = Pick<Field<unknown>, "dirty" | "discard">;
export type Tracked = Pick<Field<unknown>, "dirty" | "conflict" | "keep" | "discard">;

/** Several text fields that are saved together. */
export const createForm = <K extends string>(fields: Record<K, Field<string>>) => {
  const entries = Object.entries(fields) as [K, Field<string>][];
  return {
    fields,
    values: () =>
      Object.fromEntries(entries.map(([key, field]) => [key, field.value()])) as Record<K, string>,
    settle: (sent: Record<K, string>) => {
      for (const [key, field] of entries) field.settle(sent[key]);
    },
    conflict: () => entries.some(([, field]) => field.conflict()),
  };
};

/** Knows every input of the page that is not saved yet. */
export const createInputs = () => {
  // Fields come and go while the page renders, for example with a new text.
  const [inputs, setInputs] = createSignal<readonly Input[]>([], { ownedWrite: true });
  return {
    track: <T extends Input>(input: T) => {
      setInputs((current) => [...current, input]);
      onCleanup(() => setInputs((current) => current.filter((entry) => entry !== input)));
      return input;
    },
    unsaved: () => inputs().some((input) => input.dirty()),
    discard: () => {
      for (const input of untrack(inputs)) input.discard();
    },
  };
};
export type Inputs = ReturnType<typeof createInputs>;

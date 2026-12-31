import { createSignal, onCleanup, untrack } from "solid-js";

/** For fields the server stores without surrounding spaces. */
export const sameTrimmed = (first: string, second: string) => first.trim() === second.trim();

/**
 * Shows the stored value until someone types, and remembers what was stored at that moment.
 * If someone else stores a different value meanwhile, both stay available as a conflict.
 */
export const createField = <T>(
  stored: () => T,
  same: (first: T, second: T) => boolean = (first, second) => first === second,
  text: (value: T) => string = String,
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
    /** What someone typed, readable even after the stored value is gone. */
    typed: () => {
      const current = edit();
      return current && !same(current.value, current.base) ? text(current.value) : null;
    },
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
export type Input = Pick<Field<unknown>, "dirty" | "typed" | "discard">;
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
    discard: () => {
      for (const [, field] of entries) field.discard();
    },
    conflict: () => entries.some(([, field]) => field.conflict()),
  };
};

type Entry = { label: string; input: Input };

/** Knows every input of the page that is not saved yet. */
export const createInputs = () => {
  // Fields come and go while the page renders, for example with a new text.
  const [shown, setShown] = createSignal<readonly Entry[]>([], { ownedWrite: true });
  // Typed text outlives its field, for example if someone else deletes the entry.
  const [gone, setGone] = createSignal<readonly Entry[]>([], { ownedWrite: true });
  const left = () => gone().filter(({ input }) => input.typed() !== null);
  const discardLeft = () => {
    for (const { input } of untrack(gone)) input.discard();
    setGone([]);
  };
  return {
    track: <T extends Input>(label: string, input: T) => {
      const entry = { label, input };
      setShown((current) => [...current, entry]);
      onCleanup(() => {
        setShown((current) => current.filter((other) => other !== entry));
        if (untrack(input.typed) !== null) setGone((current) => [...current, entry]);
      });
      return input;
    },
    left,
    unsaved: () => shown().some(({ input }) => input.dirty()) || left().length > 0,
    discardLeft,
    discard: () => {
      for (const { input } of untrack(shown)) input.discard();
      discardLeft();
    },
  };
};
export type Inputs = ReturnType<typeof createInputs>;

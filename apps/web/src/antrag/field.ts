import { createSignal, onCleanup, untrack } from "solid-js";

/** For fields the server stores without surrounding spaces. */
export const sameTrimmed = (first: string, second: string) => first.trim() === second.trim();

type Edit<T> = { value: T; base: T; changed: boolean };

/**
 * Shows the stored value until someone types, and remembers what was stored at that moment.
 * If someone else stores a different value meanwhile, both stay available as a conflict.
 */
export const createField = <T>(
  stored: () => T,
  same: (first: T, second: T) => boolean = (first, second) => first === second,
  text: (value: T) => string = String,
) => {
  const [edit, setEdit] = createSignal<Edit<T>>();
  /** What the field shows. Input that changed nothing gives way to a newer stored value. */
  const shown = (current: Edit<T> | undefined, now: T) =>
    current && (current.changed || same(current.base, now)) ? current.value : now;
  const value = () => shown(edit(), stored());
  const dirty = () => !same(value(), stored());
  return {
    value,
    dirty,
    /** What someone typed, readable even after the stored value is gone. */
    typed: () => {
      const current = edit();
      return current?.changed ? text(current.value) : null;
    },
    conflict: () => {
      const current = edit();
      return current !== undefined && dirty() && !same(current.base, stored());
    },
    set: (next: T) => {
      const now = untrack(stored);
      const changed = !same(next, now);
      // If the field showed the stored value until now, the new input builds on that.
      setEdit((current) => ({
        value: next,
        base: current && changed && !same(shown(current, now), now) ? current.base : now,
        changed,
      }));
    },
    /** After saving: show the stored value again, unless something newer was typed meanwhile. */
    settle: (sent: T) =>
      setEdit((current) =>
        current && current.value !== sent
          ? { value: current.value, base: sent, changed: !same(current.value, sent) }
          : undefined,
      ),
    /** Resolve a conflict in favor of what was typed. */
    keep: () => {
      const base = untrack(stored);
      setEdit((current) => current && { ...current, base });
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
    dirty: () => entries.some(([, field]) => field.dirty()),
    conflict: () => entries.some(([, field]) => field.conflict()),
  };
};

type Entry = {
  label: string;
  input: Input;
  part: string | undefined;
  /** False for input that no release contains, such as the date of a submission */
  blocks: boolean;
};

/** Knows every input of the page that is not saved yet. */
export const createInputs = () => {
  // Fields come and go while the page renders, for example with a new text.
  const [shown, setShown] = createSignal<readonly Entry[]>([], { ownedWrite: true });
  // Typed text outlives its field, for example if someone else deletes the entry.
  const [gone, setGone] = createSignal<readonly Entry[]>([], { ownedWrite: true });
  const state = { unsaved: new Set<Input>() };
  const left = () => gone().filter(({ input }) => input.typed() !== null);
  const discardLeft = () => {
    for (const { input } of untrack(gone)) input.discard();
    setGone([]);
  };
  const add = (entry: Entry) => {
    setShown((current) => [...current, entry]);
    onCleanup(() => {
      setShown((current) => current.filter((other) => other !== entry));
      if (state.unsaved.has(entry.input) && untrack(entry.input.typed) !== null)
        setGone((current) => [...current, entry]);
    });
  };
  return {
    /** The part says which entry of a list the input belongs to. */
    track: <T extends Input>(label: string, input: T, part?: string) => {
      add({ label, input, part, blocks: true });
      return input;
    },
    /** For input that goes along with the submission: nobody loses it, and nothing waits for it. */
    trackAside: <T extends Input>(label: string, input: T) => {
      add({ label, input, part: undefined, blocks: false });
      return input;
    },
    /** Call right before fields may go away. Afterwards they no longer know what was stored. */
    remember: () => {
      const dirty = untrack(shown).filter(({ input }) => untrack(input.dirty));
      state.unsaved = new Set(dirty.map(({ input }) => input));
    },
    left,
    /** The names of what is typed but not saved yet, so it can be found in another part */
    blockingLabels: () =>
      shown().flatMap(({ label, input, blocks }) => (blocks && input.dirty() ? [label] : [])),
    /** The entries of a list that must stay on screen, because something in them is not saved */
    unsavedParts: () =>
      shown().flatMap(({ part, input }) => (part !== undefined && input.dirty() ? [part] : [])),
    unsaved: () => shown().some(({ input }) => input.dirty()) || left().length > 0,
    /** Releasing or sending now would leave this out. */
    blocking: () =>
      shown().some(({ input, blocks }) => blocks && input.dirty()) ||
      left().some(({ blocks }) => blocks),
    discardLeft,
    discardBlocking: () => {
      for (const { input, blocks } of untrack(shown)) if (blocks) input.discard();
      discardLeft();
    },
  };
};
export type Inputs = ReturnType<typeof createInputs>;

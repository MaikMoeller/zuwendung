import { createSignal } from "solid-js";

/**
 * Shows the stored value until someone types. A reload after a conflict therefore never
 * replaces what was typed.
 */
export const createField = <T>(stored: () => T) => {
  const [edit, setEdit] = createSignal<{ value: T }>();
  const value = () => {
    const current = edit();
    return current ? current.value : stored();
  };
  return {
    value,
    set: (next: T) => setEdit({ value: next }),
    /** Show the stored value again, unless something newer was typed meanwhile. */
    settle: (sent: T) => setEdit((current) => (current?.value === sent ? undefined : current)),
  };
};

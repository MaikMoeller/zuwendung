import { createField, createForm, type Field, sameTrimmed } from "../antrag/field.ts";
import type { Work } from "../deadlines/work.ts";

type Spec = { label: string; stored: () => string; show?: (value: string) => string };

/** Text fields of one form, each known to the page until it is saved. */
export const createTracked = <K extends string>(
  work: Work,
  name: string,
  specs: Record<K, Spec>,
) => {
  const keys = Object.keys(specs) as K[];
  const fields = Object.fromEntries(
    keys.map((key) => [
      key,
      work.inputs.track(
        `${name}: ${specs[key].label}`,
        createField<string>(specs[key].stored, sameTrimmed, specs[key].show),
      ),
    ]),
  ) as Record<K, Field<string>>;
  return {
    ...createForm(fields),
    dirty: () => keys.some((key) => fields[key].dirty()),
    states: () =>
      keys.map((key) => ({
        label: specs[key].label,
        field: fields[key],
        stored: () => {
          const { stored, show } = specs[key];
          return show ? show(stored()) : stored();
        },
      })),
  };
};

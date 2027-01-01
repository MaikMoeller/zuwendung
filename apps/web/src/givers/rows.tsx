import { Button, controlClass, labelClass } from "@zuwendung/ui";
import { createSignal, For, Show } from "solid-js";
import { createField, type Field } from "../antrag/field.ts";
import type { Work } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { m } from "../paraglide/messages.js";

export type Column = {
  key: string;
  label: () => string;
  type?: "date" | "email" | "tel" | "url";
  required?: boolean;
  maxlength?: number;
};
export type Row = Record<string, string>;
type Keyed = { key: number; values: Row };

const same = (left: Row, right: Row) =>
  Object.keys({ ...left, ...right }).every((key) => (left[key] ?? "") === (right[key] ?? ""));
const sameRows = (left: Keyed[], right: Keyed[]) =>
  left.length === right.length &&
  left.every((row, index) => same(row.values, right[index]?.values ?? {}));

export const rowsText = (rows: Keyed[]) =>
  rows.map((row) => Object.values(row.values).filter(Boolean).join(", ")).join("\n");

/** A list that is edited and saved as one value. */
export const createRows = (stored: () => Row[]) =>
  createField<Keyed[]>(() => stored().map((values, key) => ({ key, values })), sameRows, rowsText);

export const rowValues = (rows: Keyed[]) => rows.map((row) => row.values);

export const RowList = (props: {
  work: Work;
  id: string;
  title: string;
  columns: Column[];
  field: Field<Keyed[]>;
  max: number;
  add: string;
  name: (index: number) => string;
}) => {
  const [added, setAdded] = createSignal(0);
  const rows = () => props.field.value();
  const change = (key: number, column: string, value: string) =>
    props.field.set(
      rows().map((row) =>
        row.key === key ? { key, values: { ...row.values, [column]: value } } : row,
      ),
    );
  const append = () => {
    // Negative keys never meet the keys of stored rows.
    const key = -added() - 1;
    setAdded(added() + 1);
    const values = Object.fromEntries(props.columns.map((column) => [column.key, ""]));
    props.field.set([...rows(), { key, values }]);
    focus(`${props.id}-${key}-${props.columns[0]?.key}`);
  };
  const remove = (key: number) => {
    props.work.inputs.remember();
    props.field.set(rows().filter((row) => row.key !== key));
    focus(`${props.id}-add`);
  };
  return (
    <fieldset class="grid grid-cols-1 min-w-0 gap-4 rounded-lg border border-border p-4">
      <legend>{props.title}</legend>
      <For each={rows()} keyed={(row) => row.key}>
        {(row, index) => (
          <fieldset class="grid grid-cols-1 gap-3 border-border border-t py-4 wrap-anywhere">
            <legend>{props.name(index())}</legend>
            <For each={props.columns}>
              {(column) => (
                <label class={labelClass}>
                  {column.label()}
                  <input
                    class={controlClass}
                    id={`${props.id}-${row().key}-${column.key}`}
                    type={column.type ?? "text"}
                    required={column.required ?? false}
                    maxlength={column.maxlength}
                    value={row().values[column.key] ?? ""}
                    onInput={(event) => change(row().key, column.key, event.currentTarget.value)}
                  />
                </label>
              )}
            </For>
            <Button onClick={() => remove(row().key)}>
              {m.entry_remove({ name: props.name(index()) })}
            </Button>
          </fieldset>
        )}
      </For>
      <Show when={rows().length < props.max}>
        <Button id={`${props.id}-add`} onClick={append}>
          {props.add}
        </Button>
      </Show>
    </fieldset>
  );
};

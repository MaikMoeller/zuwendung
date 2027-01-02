import { controlClass, labelClass } from "@zuwendung/ui";
import { For } from "solid-js";
import { dateLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { isOverdue } from "./model.ts";
import type { Person } from "./types.ts";

export const personName = (person: Person | null) => person?.name ?? m.nobody_assigned();

/** For text typed into a person field that is gone. */
export const personLabel = (people: Person[], id: string) =>
  people.find((person) => person.id === id)?.name ?? m.nobody_assigned();

export const PersonSelect = (props: {
  label: string;
  people: Person[];
  value: string;
  choose: (id: string) => void;
}) => (
  <label class={labelClass}>
    {props.label}
    <select
      class={controlClass}
      value={props.value}
      onChange={(event) => props.choose(event.currentTarget.value)}
    >
      <option value="">{m.nobody_assigned()}</option>
      <For each={props.people} keyed={(person) => person.id}>
        {(person) => <option value={person().id}>{person().name}</option>}
      </For>
    </select>
  </label>
);

/** A date, saying in words when it has passed. */
export const Due = (props: { day: string | null; today: string; done?: boolean }) => {
  const text = () => {
    if (!props.day) return m.unknown();
    return !props.done && isOverdue(props.day, props.today)
      ? m.expired({ date: dateLabel(props.day) })
      : dateLabel(props.day);
  };
  return <span>{text()}</span>;
};

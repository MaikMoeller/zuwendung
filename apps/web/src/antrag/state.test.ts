import { createRoot, createSignal, flush } from "solid-js";
import { expect, it } from "vitest";
import { createField, createForm, createInputs } from "./field.ts";
import { createState } from "./state.ts";
import type { ApplicationData } from "./types.ts";

const stateOf = (name: string): ApplicationData =>
  ({ name, draft: {}, preview: null, packet: null, library: [] }) as unknown as ApplicationData;

it("stays outdated if an older load arrives after a newer one failed", async () => {
  const loads: PromiseWithResolvers<ApplicationData>[] = [];
  const load = () => {
    const next = Promise.withResolvers<ApplicationData>();
    loads.push(next);
    return next.promise;
  };
  const state = createRoot(() => createState(() => stateOf("start"), load));
  const settled: string[] = [];
  const first = state.reload(() => settled.push("first"));
  const second = state.reload(() => settled.push("second"));
  loads[1]?.reject(new Error("offline"));
  expect(await second).toBe(false);
  loads[0]?.resolve(stateOf("older"));
  await first;
  flush();
  expect(state.data().name).toBe("older");
  expect(state.outdated()).toBe(true);
  expect(settled).toEqual(["first"]);

  const third = state.reload();
  loads[2]?.resolve(stateOf("newest"));
  expect(await third).toBe(true);
  expect(state.outdated()).toBe(false);
  expect(settled).toEqual(["first", "second"]);
});

const setUp = (value: string) =>
  createRoot(() => {
    const [stored, setStored] = createSignal(value);
    const field = createField(stored);
    const type = (next: string) => {
      field.set(next);
      flush();
    };
    const store = (next: string) => {
      setStored(next);
      flush();
    };
    return { field, type, store };
  });

it("keeps an old value that someone types again over a newer stored one", () => {
  const { field, type, store } = setUp("A");
  type("B");
  type("A");
  store("C");
  expect(field.value()).toBe("C");
  type("A");
  expect(field.value()).toBe("A");
  expect(field.typed()).toBe("A");
  expect(field.dirty()).toBe(true);
  expect(field.conflict()).toBe(false);
});

it("keeps an old value typed over the same change by someone else", () => {
  const { field, type, store } = setUp("A");
  type("B");
  store("B");
  expect(field.dirty()).toBe(false);
  type("A");
  expect(field.value()).toBe("A");
  expect(field.dirty()).toBe(true);
  expect(field.conflict()).toBe(false);
});

it("asks if someone types the old value during a conflict", () => {
  const { field, type, store } = setUp("A");
  type("B");
  store("C");
  type("A");
  expect(field.value()).toBe("A");
  expect(field.conflict()).toBe(true);
  type("C");
  expect(field.conflict()).toBe(false);
  store("D");
  expect(field.value()).toBe("D");
});

it("keeps the old value typed again while a change is being saved", () => {
  const { field, type, store } = setUp("A");
  type("B");
  type("A");
  store("B");
  field.settle("B");
  flush();
  expect(field.value()).toBe("A");
  expect(field.typed()).toBe("A");
});

it("keeps only what is typed after saving started", () => {
  const { field, type } = setUp("A");
  const form = createForm({ field });
  type("B");
  const sent = form.values();
  type("B and more");
  form.settle(sent);
  flush();
  expect(field.typed()).toBe("B and more");
  type(sent.field);
  form.settle(sent);
  flush();
  expect(field.typed()).toBeNull();
});

it("lets a release go ahead while the reference of the submission is typed", () => {
  const { field, type } = setUp("");
  const text = setUp("A");
  const inputs = createRoot(() => createInputs());
  createRoot(() => {
    inputs.trackAside("Reference", field);
    inputs.track("Text", text.field);
  });
  type("ABC-42");
  flush();
  expect([inputs.unsaved(), inputs.blocking(), inputs.blockingLabels()]).toEqual([true, false, []]);
  text.type("B");
  flush();
  expect([inputs.blocking(), inputs.blockingLabels()]).toEqual([true, ["Text"]]);
  inputs.discardBlocking();
  flush();
  expect([field.value(), text.field.value()]).toEqual(["ABC-42", "A"]);
});

it("rescues only input that was unsaved when its field went away", () => {
  const { field, type, store } = setUp("A");
  const other = setUp("A");
  const inputs = createRoot(() => createInputs());
  const drop = createRoot((dispose) => {
    inputs.track("Saved by someone else", field);
    inputs.track("Unsaved", other.field);
    return dispose;
  });
  type("B");
  other.type("B");
  store("B");
  expect(field.dirty()).toBe(false);
  inputs.remember();
  drop();
  flush();
  expect(inputs.left().map(({ label }) => label)).toEqual(["Unsaved"]);
});

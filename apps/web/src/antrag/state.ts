import { createSignal, flush } from "solid-js";
import type { ApplicationData } from "./types.ts";

/**
 * Keeps the last loaded state on screen. The router would replace the page if loading fails,
 * and everything typed would be lost with it.
 */
export const createState = (
  initial: () => ApplicationData,
  load: () => Promise<ApplicationData>,
) => {
  const [data, setData] = createSignal(initial);
  const [outdated, setOutdated] = createSignal(false);
  const turns = { started: 0, shown: 0 };
  // Saved input stays in its field until a state loaded after saving is on screen.
  const waiting: { turn: number; settle: () => void }[] = [];
  const show = (turn: number, next: ApplicationData) => {
    turns.shown = turn;
    setData(() => next);
    setOutdated(false);
    flush();
    const ready = waiting.filter((entry) => entry.turn <= turn);
    waiting.splice(0, waiting.length, ...waiting.filter((entry) => entry.turn > turn));
    for (const { settle } of ready) settle();
    flush();
  };
  /** Resolves to false if the page could not be brought up to date. */
  const reload = async (settle?: () => void) => {
    const turn = ++turns.started;
    if (settle) waiting.push({ turn, settle });
    try {
      const next = await load();
      // A load that started later already shows a newer state.
      if (turn > turns.shown) show(turn, next);
      return true;
    } catch {
      if (turn < turns.shown) return true;
      setOutdated(true);
      return false;
    }
  };
  return { data, outdated, reload };
};

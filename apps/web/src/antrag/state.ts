import { createSignal, flush } from "solid-js";

/**
 * Keeps the last loaded state on screen. The router would replace the page if loading fails,
 * and everything typed would be lost with it.
 */
export const createState = <T extends object>(
  initial: () => T,
  load: () => Promise<T>,
  /** Runs right before another state replaces the one on screen. */
  leaving: () => void = () => {},
) => {
  // The casts tell Solid that a state is never a function itself.
  const [data, setData] = createSignal(initial as () => Exclude<T, (...args: never[]) => unknown>);
  const [outdated, setOutdated] = createSignal(false);
  const turns = { started: 0, shown: 0, failed: 0 };
  // Saved input stays in its field until a state loaded after saving is on screen.
  const waiting: { turn: number; settle: () => void }[] = [];
  const show = (turn: number, next: T) => {
    turns.shown = turn;
    leaving();
    setData(() => next as Exclude<T, (...args: never[]) => unknown>);
    // A load that started later and failed may have missed something newer.
    setOutdated(turn < turns.failed);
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
      turns.failed = Math.max(turns.failed, turn);
      setOutdated(true);
      return false;
    }
  };
  return { data, outdated, reload };
};

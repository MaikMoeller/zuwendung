import { createSignal, onSettled } from "solid-js";

/** True where a table has enough room next to the sidebar */
export const createWide = () => {
  const query = window.matchMedia("(min-width: 64rem)");
  const [wide, setWide] = createSignal(query.matches);
  onSettled(() => {
    const update = () => setWide(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  });
  return wide;
};

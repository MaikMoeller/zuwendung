/** The part of the page that the address names, or the first one */
export const activeTab = (keys: readonly string[], search: object) => {
  const named = "bereich" in search ? search.bereich : undefined;
  return keys.find((key) => key === named) ?? keys[0];
};

/** The part that hides this element, if any */
export const hiddenTab = (element: Element | null) =>
  element?.closest<HTMLElement>("[data-tab][hidden]")?.dataset.tab;

/**
 * Pages with parts load once per visit: changing the part must not run the loader, because a
 * failing one would take all typed input with it.
 */
export const oncePerVisit = ({ cause }: { cause: string }) => cause !== "stay";

import { describe, expect, it } from "vitest";
import { activeTab, oncePerVisit } from "./tab-state.ts";

describe("parts of a page", () => {
  const keys = ["ueberblick", "verlauf"];
  it("opens the named part", () => {
    expect(activeTab(keys, { bereich: "verlauf" })).toBe("verlauf");
  });
  it("opens the first part without or with an unknown name", () => {
    expect(activeTab(keys, {})).toBe("ueberblick");
    expect(activeTab(keys, { bereich: "fremd" })).toBe("ueberblick");
  });
  it("loads on entering, not on changing the part", () => {
    expect(oncePerVisit({ cause: "enter" })).toBe(true);
    expect(oncePerVisit({ cause: "stay" })).toBe(false);
  });
});

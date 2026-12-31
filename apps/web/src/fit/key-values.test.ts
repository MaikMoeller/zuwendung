import { describe, expect, it } from "vitest";
import { deadlineKind, invalidNumber, keyBody } from "./key-values.ts";

const stored = { deadlineState: "bekannt", deadlineRule: null };
const sent = { fundingRate: "80", effort: "3", kind: "unklar", deadline: "", deadlineFrom: "" };

describe("deadline kind", () => {
  it("calls a date fixed only once somebody has said so", () => {
    expect(deadlineKind({ ...stored, deadlineFixed: true })).toBe("fest");
    expect(deadlineKind({ ...stored, deadlineFixed: null })).toBe("unklar");
    expect(deadlineKind({ ...stored, deadlineFixed: false })).toBe("unklar");
    expect(deadlineKind(stored)).toBe("unklar");
  });

  it("keeps a date of unclear kind without storing it as fixed", () => {
    expect(keyBody({ ...sent, deadline: "2027-03-31" })).toMatchObject({
      deadlineState: "bekannt",
      deadline: "2027-03-31",
      deadlineFixed: false,
      deadlineRule: null,
    });
    expect(keyBody({ ...sent, kind: "fest", deadline: "2027-03-31" })).toMatchObject({
      deadlineFixed: true,
    });
    expect(keyBody(sent)).toMatchObject({ deadlineState: "unklar", deadline: null });
    expect(keyBody({ ...sent, kind: "laufend", deadline: "2027-03-31" })).toMatchObject({
      deadlineState: "laufend",
      deadline: null,
      deadlineFixed: false,
    });
  });
});

describe("numbers", () => {
  it("refuses what is not a whole number in range instead of deleting the stored value", () => {
    for (const fundingRate of ["abc", "80 %", "1e2", "12,5", "101", "-1"])
      expect(invalidNumber({ ...sent, fundingRate }), fundingRate).toBe("rate");
    for (const effort of ["0", "6", "x"])
      expect(invalidNumber({ ...sent, effort }), effort).toBe("effort");
    for (const fundingRate of ["", " ", "0", "100", " 80 "])
      expect(invalidNumber({ ...sent, fundingRate }), fundingRate).toBeNull();
  });
});

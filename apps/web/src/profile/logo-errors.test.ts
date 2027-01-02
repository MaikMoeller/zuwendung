import { expect, it } from "vitest";
import { logoErrors } from "./logo-errors.ts";

it("names the refused part and what helps", () => {
  expect(logoErrors.logo_element?.({ error: "logo_element", detail: "script" })).toContain(
    "„script“",
  );
  expect(logoErrors.logo_attribute?.({ detail: "onload" })).toContain("„onload“");
  expect(logoErrors.logo_element?.({})).not.toContain("undefined");
  expect(logoErrors.logo_too_large?.({})).toBe(logoErrors.too_large?.({}));
});

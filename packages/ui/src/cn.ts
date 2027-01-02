/** Joins class names and drops the empty ones: `cn("px-3", active && "bg-tint")`. */
export const cn = (...values: (string | false | null | undefined)[]): string =>
  values.filter(Boolean).join(" ");

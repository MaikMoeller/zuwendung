export type Message = { subject: string; body: string; marks: string[]; shifts: number[] };

/** Text from outside on one line, so it cannot pose as another entry of the mail. */
export const text = (value: string) => value.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").trim();
export const link = (url: string, type: "akten" | "treffer", id: string) =>
  `${url}/${type}/${encodeURIComponent(id)}`;
export const date = (value: string | null) => value?.split("-").reverse().join(".") ?? "unklar";

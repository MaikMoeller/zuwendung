export type Message = { subject: string; body: string; marks: string[]; shifts: number[] };

/**
 * Text from outside on one line, so it cannot pose as another entry of the mail. Mail programs turn
 * addresses into links, so an address stays readable but is broken up: "https: example[.]org".
 */
export const text = (value: string) =>
  value
    .replace(/\p{Cf}+/gu, "")
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ")
    .replace(/:[/\\]+/g, ": ")
    .replace(/(?<=[\p{L}\p{N}-])[.\u3002\uFF0E\uFF61](?=[\p{L}\p{N}-]*\p{L}{2})/gu, "[.]")
    .trim();
export const link = (url: string, type: "akten" | "treffer", id: string) =>
  `${url}/${type}/${encodeURIComponent(id)}`;
export const date = (value: string | null) => value?.split("-").reverse().join(".") ?? "unklar";

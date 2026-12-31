import { expect, it } from "vitest";
import { text } from "./text.ts";

it("breaks up everything a mail program would turn into a link", () => {
  for (const [value, shown] of [
    ["Fonds · https://a.example.org/login", "Fonds · https: a[.]example[.]org/login"],
    ["www.example.org", "www[.]example[.]org"],
    ["hilfe@example.org", "hilfe@example[.]org"],
    ["http:http:////example.org", "http:http: example[.]org"],
    ["https://192.0.2.1/x", "https: 192.0.2.1/x"],
    ["exam\u00adple\u200b.org", "example[.]org"],
    ["example\u3002org", "example[.]org"],
  ])
    expect(text(value ?? "")).toBe(shown);
});

it("leaves ordinary names alone", () => {
  for (const name of [
    "Sportfonds Musterdorf e.V.",
    "Frist 01.08.2027, z.B. für Bälle",
    "Stiftung Nr. 3 (Kreis/Stadt): Jugend",
    "Förderung bis 5.000 €",
  ])
    expect(text(name)).toBe(name);
});

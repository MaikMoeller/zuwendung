import { addDays } from "@zuwendung/foerderung";

const escapeText = (value: string) =>
  value
    .replaceAll("\\", "\\\\")
    .replace(/\r\n|\r|\n|\p{Zl}|\p{Zp}/gu, "\\n")
    .replace(/\p{Cc}/gu, " ")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,");

const fold = (line: string) => {
  const parts: string[] = [];
  // let: count the actual UTF-8 bytes and keep each code point intact.
  let current = "";
  // let: restart the byte budget at each continuation line.
  let bytes = 0;
  for (const point of line) {
    const length = Buffer.byteLength(point);
    if (bytes + length > 75) {
      parts.push(current);
      current = " ";
      bytes = 1;
    }
    current += point;
    bytes += length;
  }
  return [...parts, current].join("\r\n");
};

const compact = (value: string) => value.replaceAll("-", "");
export const eventCalendar = (
  uid: string,
  due: string,
  title: string,
  description: string,
  now: number,
) =>
  [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Zuwendung//Fristen//DE",
    "BEGIN:VEVENT",
    `UID:${escapeText(uid)}`,
    `DTSTAMP:${new Date(now).toISOString().replace(/[-:]|\.\d{3}/g, "")}`,
    `DTSTART;VALUE=DATE:${compact(due)}`,
    due === "9999-12-31" ? "DURATION:P1D" : `DTEND;VALUE=DATE:${compact(addDays(due, 1))}`,
    `SUMMARY:${escapeText(title)}`,
    `DESCRIPTION:${escapeText(description)}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");

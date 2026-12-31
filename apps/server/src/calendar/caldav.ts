import { createHmac } from "node:crypto";

export type CalendarAccess = {
  target: string;
  write: (uid: string, calendar: string | null) => Promise<boolean>;
};

const parse = (value: string) => {
  try {
    const url = new URL(value);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (
      (url.protocol === "https:" || (url.protocol === "http:" && local)) &&
      url.username &&
      url.password &&
      !url.hash &&
      !url.search
    ) {
      const username = decodeURIComponent(url.username);
      if (username.includes(":")) throw new Error("Invalid Basic Auth username");
      const credentials = `${username}:${decodeURIComponent(url.password)}`;
      url.username = "";
      url.password = "";
      if (!url.pathname.endsWith("/")) url.pathname += "/";
      return { url, username, auth: `Basic ${Buffer.from(credentials).toString("base64")}` };
    }
  } catch {
    // Invalid settings can contain credentials.
  }
  throw new Error("Invalid ZUWENDUNG_CALDAV_URL");
};

export const calendarAccess = (value: string, secret: string, request = fetch): CalendarAccess => {
  const { url, username, auth } = parse(value);
  return {
    target: createHmac("sha256", secret)
      .update(JSON.stringify([url.href, username]))
      .digest("hex"),
    write: async (uid, calendar) => {
      try {
        const destination = new URL(`${encodeURIComponent(uid)}.ics`, url);
        const headers = new Headers({ Authorization: auth });
        if (calendar !== null) headers.set("Content-Type", "text/calendar; charset=utf-8");
        const response = await request(destination, {
          method: calendar === null ? "DELETE" : "PUT",
          headers,
          body: calendar,
          redirect: "manual",
          signal: AbortSignal.timeout(8_000),
        });
        await response.body?.cancel();
        return response.ok || (calendar === null && response.status === 404);
      } catch {
        return false;
      }
    },
  };
};

import { emailAddress } from "@zuwendung/foerderung";
import { z } from "zod";
import { mailAccess } from "./application/mail.ts";
import { calendarAccess } from "./calendar/caldav.ts";

const schema = z.object({
  ZUWENDUNG_URL: z.url({ protocol: /^https?$/ }).refine((value) => {
    const url = new URL(value);
    return (
      value.replace(/\/$/, "") === url.origin &&
      (url.protocol === "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    );
  }),
  ZUWENDUNG_SECRET_KEY: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
  // Compose files pass an unset variable as an empty string.
  ZUWENDUNG_SETUP_CODE: z.preprocess(
    (value) => value || undefined,
    z
      .string()
      .regex(/^[A-HJ-NP-Z2-9]{4}(?:-[A-HJ-NP-Z2-9]{4}){2}$/)
      .optional(),
  ),
  ZUWENDUNG_PORT: z.coerce.number().int().min(1).max(65535).default(8210),
  ZUWENDUNG_HOST: z.string().min(1).default("127.0.0.1"),
  ZUWENDUNG_DATA_DIR: z.string().min(1).default("data"),
  ZUWENDUNG_WEB_DIR: z.string().min(1).default("apps/web/dist"),
  ZUWENDUNG_TRUSTED_PROXIES: z.string().optional(),
  ZUWENDUNG_SKIN_DIR: z.preprocess((value) => value || undefined, z.string().optional()),
  ZUWENDUNG_SMTP_URL: z.preprocess((value) => value || undefined, z.string().optional()),
  ZUWENDUNG_CALDAV_URL: z.preprocess((value) => value || undefined, z.string().optional()),
  ZUWENDUNG_MAIL_FROM: z.preprocess(
    (value) => value || undefined,
    z.string().refine(emailAddress).optional(),
  ),
});

export const readEnv = (source: Record<string, string | undefined>) => {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new Error(
      `Invalid or missing settings: ${result.error.issues.map((issue) => issue.path.join(".")).join(", ")}`,
    );
  }
  const settings = result.data;
  const { ZUWENDUNG_SMTP_URL: smtp, ZUWENDUNG_MAIL_FROM: from } = settings;
  if (Boolean(smtp) !== Boolean(from))
    throw new Error("Configure both ZUWENDUNG_SMTP_URL and ZUWENDUNG_MAIL_FROM");
  if (smtp) mailAccess(smtp);
  const caldav = settings.ZUWENDUNG_CALDAV_URL;
  const calendar = caldav ? calendarAccess(caldav, settings.ZUWENDUNG_SECRET_KEY) : undefined;
  return {
    url: new URL(settings.ZUWENDUNG_URL).origin,
    secret: settings.ZUWENDUNG_SECRET_KEY,
    setupCode: settings.ZUWENDUNG_SETUP_CODE,
    port: settings.ZUWENDUNG_PORT,
    host: settings.ZUWENDUNG_HOST,
    dataDir: settings.ZUWENDUNG_DATA_DIR,
    webDir: settings.ZUWENDUNG_WEB_DIR,
    skinDir: settings.ZUWENDUNG_SKIN_DIR,
    proxies: settings.ZUWENDUNG_TRUSTED_PROXIES,
    calendar,
    mail: smtp && from ? { url: smtp, from } : undefined,
  };
};

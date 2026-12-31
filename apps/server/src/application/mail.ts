import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { smtpAccessFromUrl, smtpOptions } from "@speicherstadt/mail/smtp";
import nodemailer from "nodemailer";
import SMTPConnection from "nodemailer/lib/smtp-connection";

export type Delivery = "sent" | "failed" | "uncertain";
export type Mailer = {
  from: string;
  deliver: (envelope: { from: string; to: string }, raw: Buffer) => Promise<Delivery>;
};
type Attachment = { name: string; type: string; content: Buffer };

export const composeMail = async (
  way: { recipient: string; subject: string; body: string },
  from: string,
  timestamp: number,
  attachments: Attachment[],
) => {
  const messageId = `<${randomUUID()}@${from.split("@")[1]}>`;
  const transport = nodemailer.createTransport({ streamTransport: true, buffer: true });
  const result = await transport.sendMail({
    from,
    replyTo: from,
    to: way.recipient,
    subject: way.subject,
    text: way.body,
    date: new Date(timestamp),
    messageId,
    newline: "windows",
    textEncoding: "base64",
    disableFileAccess: true,
    disableUrlAccess: true,
    attachments: attachments.map(({ name, type, content }) => ({
      filename: name,
      contentType: type,
      content,
    })),
  });
  if (!Buffer.isBuffer(result.message)) throw new Error("Missing MIME bytes");
  return { messageId, mime: result.message };
};

const failure = (dataStarted: boolean, error: unknown): Delivery => {
  if (!dataStarted) return "failed";
  if (typeof error === "object" && error !== null && "command" in error) {
    if (error.command === "MAIL FROM" || error.command === "RCPT TO") return "failed";
    if (
      error.command === "DATA" &&
      "responseCode" in error &&
      typeof error.responseCode === "number" &&
      error.responseCode >= 400 &&
      error.responseCode < 600
    )
      return "failed";
  }
  return "uncertain";
};

// Plain SMTP would expose the application and the password on the network.
export const mailAccess = (url: string): ReturnType<typeof smtpAccessFromUrl> => {
  try {
    const access = smtpAccessFromUrl(url);
    const local = ["localhost", "127.0.0.1", "::1"].includes(access.host);
    if (access.host && (access.security !== "none" || local)) return access;
  } catch {
    // The parser's message can contain parts of the URL.
  }
  throw new Error("Invalid ZUWENDUNG_SMTP_URL");
};

// Soll's required-TLS settings. Nodemailer pipes the message only after the DATA reply.
export const smtpMailer = (
  url: string,
  from: string,
  limits = { connectMs: 10_000, socketMs: 20_000, totalMs: 40_000 },
): Mailer => {
  const access = mailAccess(url);
  return {
    from,
    deliver: (envelope, raw) =>
      new Promise<Delivery>((resolve) => {
        const state = { dataStarted: false, done: false };
        const connection = new SMTPConnection({
          ...smtpOptions(access, limits),
          dnsTimeout: limits.connectMs,
          socketCloseTimeout: 0,
          logger: false,
        });
        const finish = (result: Delivery) => {
          if (state.done) return;
          state.done = true;
          clearTimeout(timeout);
          connection.close();
          resolve(result);
        };
        const onError = (error: unknown) => finish(failure(state.dataStarted, error));
        const timeout = setTimeout(() => onError(null), limits.totalMs);
        connection.on("error", onError);
        const send = () => {
          if (state.done) return;
          const message = new Readable({
            read() {
              state.dataStarted = true;
              this.push(raw);
              this.push(null);
            },
          });
          connection.send(envelope, message, (error, info) => {
            if (error) return onError(error);
            finish(info?.accepted.length === 1 ? "sent" : "failed");
          });
        };
        connection.connect((error) => {
          if (state.done) return;
          if (error) return onError(error);
          if (!access.user) return send();
          connection.login({ user: access.user, pass: access.password }, (error) => {
            if (error) return onError(error);
            send();
          });
        });
      }),
  };
};

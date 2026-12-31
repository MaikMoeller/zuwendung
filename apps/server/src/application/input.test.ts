import { expect, it } from "vitest";
import { readEnv } from "../env.ts";
import { inspectFile } from "./file.ts";
import { writeCover, writeText } from "./input.ts";
import { smtpMailer } from "./mail.ts";
import { png } from "./test-fixture.ts";

const cover = { version: 1, subject: "Projekt Testwiese", body: "Guten Tag" };
const text = { version: 1, heading: "Test", instruction: "", text: "Test", limit: null };

it("rejects a subject that a mail program would show differently from the preview", () => {
  expect(writeCover.safeParse({ ...cover, subject: "Frage = Antwort? 50 %" }).success).toBe(true);
  for (const subject of ["=?UTF-8?B?R2VoZWlt?=", "Test\u0007", "Test\u0085", "Test\nBcc: x"])
    expect(writeCover.safeParse({ ...cover, subject }).success).toBe(false);
  expect(inspectFile("Test.png", png)).not.toBeNull();
  expect(inspectFile("=?UTF-8?Q?Test?=.png", png)).toBeNull();
});

it("rejects lone surrogates instead of replacing them silently", () => {
  expect(writeCover.safeParse({ ...cover, subject: "Test \ud83e" }).success).toBe(false);
  expect(writeCover.safeParse({ ...cover, body: "\udd8a Test" }).success).toBe(false);
  expect(writeText.safeParse({ ...text, text: "Test \ud83e" }).success).toBe(false);
  expect(writeText.safeParse({ ...text, text: "Test 🦊" }).success).toBe(true);
});

it("accepts photos with trailing data and PDFs with a space after the version", () => {
  const start = "ffd8ffe000104a46494600010100000100010000";
  const frame = "ffc0000b080001000101011100";
  const scan = "ffda0008010100003f000102ffd9";
  const jpeg = Buffer.from(start + frame + scan, "hex");
  expect(inspectFile("Foto.jpg", jpeg)).not.toBeNull();
  expect(inspectFile("Foto.jpg", Buffer.concat([jpeg, Buffer.from("SEFT")]))).not.toBeNull();
  expect(inspectFile("Foto.jpg", jpeg.subarray(0, -2))).toBeNull();
  for (const broken of [
    start + scan,
    `${start}ffc00002${scan}`,
    `${start}ffc0000b080001000001011100${scan}`,
    `${start + frame}ffda0002ffd9`,
    `${start + frame}ffda0008010100003f00ffd9`,
    `${start + frame}ffda0002`,
    `${start}ffc0000b000001000101011100${scan}`,
    `${start + frame}ffda0008010200003f000102ffd9`,
  ])
    expect(inspectFile("Foto.jpg", Buffer.from(broken, "hex"))).toBeNull();
  const text = Buffer.concat([
    Buffer.from("ffd8ffdaffd9", "hex"),
    Buffer.from("Nur Text. ".repeat(9)),
  ]);
  expect(inspectFile("Foto.jpg", text)).toBeNull();
  const pdf = (gap: string) => Buffer.from(`%PDF-1.7${gap}\n1 0 obj\nstartxref\n9\n%%EOF\n`);
  expect(inspectFile("Satzung.pdf", pdf(" "))).not.toBeNull();
  expect(inspectFile("Satzung.pdf", pdf("5"))).toBeNull();
});

it("allows unencrypted SMTP only on this computer", () => {
  const from = "verein@example.invalid";
  const env = (smtp: string) =>
    readEnv({
      ZUWENDUNG_URL: "http://localhost:8210",
      ZUWENDUNG_SECRET_KEY: Buffer.alloc(32).toString("base64"),
      ZUWENDUNG_SMTP_URL: smtp,
      ZUWENDUNG_MAIL_FROM: from,
    });
  for (const url of ["smtp://127.0.0.1:2525?tls=no", "smtps://mail.example.invalid"])
    expect(env(url).mail).toEqual({ url, from });
  const plain = "smtp://mail.example.invalid?tls=no";
  expect(() => env(plain)).toThrow("Invalid ZUWENDUNG_SMTP_URL");
  expect(() => smtpMailer(plain, from)).toThrow("Invalid ZUWENDUNG_SMTP_URL");
});

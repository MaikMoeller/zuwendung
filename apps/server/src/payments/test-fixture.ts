import { onTestFinished } from "vitest";
import type { Mailer } from "../application/mail.ts";
import { match, setupApplication } from "../application/test-fixture.ts";

export const booking = (number: number, amount: string, name = "Testladen") =>
  [number, "2026-03-01", name, "Testzweck", amount, "TEST", "ok", "", "0,00"].join(";");

export const csv = (...rows: string[]) =>
  ["Nr;Datum;Name;Zweck;Betrag;Konto;Status;Hinweis;Kontostand", ...rows].join("\r\n");

export const receiptList = (...rows: string[]) =>
  [
    "Datei;Belegdatum;Art;Aussteller;Nummer;Betrag;Buchungen;Abgleich;Hinweis;Originalname;SHA-256",
    ...rows,
  ].join("\r\n");

export const fixture = async (mailer?: Mailer) => {
  const f = await setupApplication(mailer);
  onTestFinished(() => f.sqlite.close());
  f.sqlite.run(
    "INSERT INTO akte (id, name, status) VALUES ('a', 'Testakte A', 'bewilligt'), ('b', 'Testakte B', 'abgeschlossen')",
  );
  const form = (path: string, fields: Record<string, File | string | File[]>) => {
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) {
      if (Array.isArray(value)) for (const file of value) body.append(key, file);
      else body.set(key, value);
    }
    return f.app.request(`/api${path}`, {
      method: "POST",
      headers: { origin: "http://localhost:8210", cookie: f.cookie },
      body,
    });
  };
  const upload = (bookings: string, selection?: object, receipts?: string) =>
    form(selection ? "/zahlungen/import" : "/zahlungen/import/vorschau", {
      bookings: new File([bookings], "Buchungen 2026.csv"),
      ...(receipts === undefined ? {} : { receipts: new File([receipts], "Belegliste 2026.csv") }),
      ...(selection ? { selection: JSON.stringify(selection) } : {}),
    });
  const ingest = async (rows: string, selection: object = {}, receipts?: string) => {
    const { checksum } = await match(await upload(rows, undefined, receipts));
    return match(await upload(rows, { ...selection, checksum }, receipts));
  };
  const plan = async (id: string) => {
    const result = await match(
      await f.api(`/akten/${id}/kostenplan`, "PUT", {
        version: 0,
        items: [{ label: "Material", plannedCents: 10_000 }],
      }),
    );
    return result.items[0].id as string;
  };
  const propose = async (
    id: string,
    paymentId: string,
    itemId: string,
    projectCents: number,
    fundedCents: number,
  ) => {
    const result = await match(
      await f.api(`/akten/${id}/zuordnungen`, "POST", {
        paymentId,
        itemId,
        projectCents,
        fundedCents,
      }),
      201,
    );
    return `/akten/${id}/zuordnungen/${result.allocation.id}`;
  };
  const expenses = async () => (await match(await f.api("/zahlungen/ausgaben"))).expenses;
  return { ...f, form, upload, ingest, plan, propose, expenses };
};

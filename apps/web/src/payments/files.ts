import { applicationError } from "../antrag/action.ts";
import { api } from "../api.ts";
import { m } from "../paraglide/messages.js";

export const receiptTypes = ["application/pdf", "image/jpeg", "image/png"];
export const maxReceiptBytes = 10_000_000;
export const receiptAccept = ".pdf,.jpg,.jpeg,.png";
/** The server limits one request. Some room stays for the links and the multipart frame. */
const batchBytes = 20_000_000;

export const usableReceipt = (file: File) =>
  file.size > 0 && file.size <= maxReceiptBytes && receiptTypes.includes(file.type);

export const sha256 = async (file: File) => {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

const batches = <T extends { file: File }>(files: T[]) => {
  const result: T[][] = [];
  const state = { bytes: 0 };
  for (const entry of files) {
    const current = result.at(-1);
    if (current && state.bytes + entry.file.size <= batchBytes) {
      current.push(entry);
      state.bytes += entry.file.size;
    } else {
      result.push([entry]);
      state.bytes = entry.file.size;
    }
  }
  return result;
};

export type Upload = { file: File; paymentId?: string };
/** A receipt without a booking, known by its content */
export type Unlinked = { file: File; sha256: string };
export type Uploaded = { stored: number; unknown: Unlinked[]; error: string | null };

/** Receipts allow fewer kinds of files than other uploads. */
export const receiptError = (error: string) =>
  error === "invalid_input" || error === "too_large"
    ? m.receipt_rejected()
    : applicationError(error);

/** Stores receipts in as many requests as needed and stops at the first rejected one. */
export const uploadReceipts = async (uploads: Upload[]): Promise<Uploaded> => {
  const done: Uploaded = { stored: 0, unknown: [], error: null };
  for (const batch of batches(uploads)) {
    const data = new FormData();
    const hashed = await Promise.all(
      batch.map(async (entry) => ({ ...entry, sha256: await sha256(entry.file) })),
    );
    for (const { file } of hashed) data.append("file", file);
    const links = hashed.flatMap(({ sha256: hash, paymentId }) =>
      paymentId ? [{ sha256: hash, paymentId }] : [],
    );
    if (links.length) data.set("links", JSON.stringify(links));
    const result = await api<{ receipts: unknown[]; unknown: string[] }>(
      "/zahlungen/belege",
      "POST",
      data,
    );
    if (!result.ok) return { ...done, error: result.error };
    done.stored += result.data.receipts.length;
    done.unknown.push(
      ...hashed
        .filter((entry) => result.data.unknown.includes(entry.sha256))
        .map(({ file, sha256: hash }) => ({ file, sha256: hash })),
    );
  }
  return done;
};

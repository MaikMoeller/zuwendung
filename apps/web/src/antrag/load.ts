import { notFound } from "@tanstack/solid-router";
import { api } from "../api.ts";
import type { Case } from "../funding.ts";
import type { ApplicationData, Draft, FileInfo, Packet, Preview } from "./types.ts";

const read = async <T>(path: string) => {
  const result = await api<T>(path);
  if (result.ok) return result.data;
  if (result.status === 404) throw notFound();
  throw new Error("Application unavailable");
};

/** The approval can be revoked between reading the draft and the packet, so a 404 only means there is none. */
const readPacket = async (path: string) => {
  const result = await api<Packet>(path);
  if (result.ok) return result.data;
  if (result.status === 404) return null;
  throw new Error("Application unavailable");
};

const loadOnce = async (id: string): Promise<ApplicationData> => {
  const base = `/akten/${encodeURIComponent(id)}`;
  const [record, draft] = await Promise.all([
    read<{ row: Case }>(base),
    read<Draft>(`${base}/antrag`),
  ]);
  const attempt = draft.submission?.status;
  const editable = draft.status === "entwurf" && attempt !== "sending" && attempt !== "uncertain";
  const [preview, packet, library] = await Promise.all([
    editable ? read<Preview>(`${base}/antrag/vorschau`) : null,
    draft.approval || attempt === "sent" ? readPacket(`${base}/antrag/paket`) : null,
    editable ? read<{ files: FileInfo[] }>("/vereinsunterlagen") : null,
  ]);
  return { name: record.row.name, draft, preview, packet, library: library?.files ?? [] };
};

/** Someone may change or approve the draft between the requests. */
export const loadApplication = async (id: string, attempts = 3): Promise<ApplicationData> => {
  const state = await loadOnce(id);
  const { draft, preview, packet } = state;
  const samePreview = !preview || preview.version === draft.version;
  const samePacket =
    draft.submission?.status === "sent" || draft.approval?.id === packet?.approval.id;
  if (samePreview && samePacket) return state;
  if (attempts > 1) return loadApplication(id, attempts - 1);
  if (!samePreview) throw new Error("Application keeps changing");
  // Show the draft, but offer nothing to send that does not belong to it.
  return { ...state, draft: { ...draft, approval: null }, packet: null };
};

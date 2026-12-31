import { createFileRoute, notFound } from "@tanstack/solid-router";
import { For } from "solid-js";
import { ApplicationPage } from "../antrag/page.tsx";
import type { Draft, FileInfo, Packet, Preview } from "../antrag/types.ts";
import { api } from "../api.ts";
import type { Case } from "../funding.ts";

const read = async <T,>(path: string) => {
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

const load = async (id: string) => {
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

const Application = () => {
  const data = Route.useLoaderData();
  const params = Route.useParams();
  return <For each={[params().id]}>{(id) => <ApplicationPage akteId={id} data={data()} />}</For>;
};

export const Route = createFileRoute("/akten_/$id_/antrag")({
  component: Application,
  loader: ({ params }) => load(params.id),
});

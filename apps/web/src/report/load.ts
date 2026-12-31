import { notFound } from "@tanstack/solid-router";
import { api } from "../api.ts";
import type { ReportData, ReportPacket, ReportPageData, ReportView } from "./types.ts";

export const reportBase = (akteId: string, obligationId: string) =>
  `/akten/${encodeURIComponent(akteId)}/pflichten/${encodeURIComponent(obligationId)}/bericht`;

const read = async <T>(path: string) => {
  const result = await api<T>(path);
  if (result.ok) return result.data;
  if (result.status === 404) throw notFound();
  throw new Error("Report unavailable");
};

/** A 404 only means that there is no approval any more. */
const readPacket = async (path: string) => {
  const result = await api<ReportPacket>(path);
  if (result.ok) return result.data;
  if (result.status === 404) return null;
  throw new Error("Report unavailable");
};

const loadOnce = async (base: string): Promise<ReportPageData> => {
  const report = await read<ReportData>(base);
  const attempt = report.submission?.status;
  const editable =
    report.obligation.fulfilledAt === null && attempt !== "sending" && attempt !== "uncertain";
  const [preview, packet] = await Promise.all([
    editable ? read<ReportView>(`${base}/vorschau`) : null,
    report.approval || attempt === "sent" ? readPacket(`${base}/paket`) : null,
  ]);
  return { report, preview, packet };
};

/** Someone may change or approve the report between the requests. */
export const loadReport = async (base: string, attempts = 3): Promise<ReportPageData> => {
  const state = await loadOnce(base);
  const { report, preview, packet } = state;
  const samePreview = !preview || preview.version === report.version;
  const samePacket =
    report.submission?.status === "sent" || report.approval?.id === packet?.approval.id;
  if (samePreview && samePacket) return state;
  if (attempts > 1) return loadReport(base, attempts - 1);
  if (!samePreview) throw new Error("Report keeps changing");
  return { report: { ...report, approval: null }, preview, packet: null };
};

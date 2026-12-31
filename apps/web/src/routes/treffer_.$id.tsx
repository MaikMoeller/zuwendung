import { createFileRoute, notFound } from "@tanstack/solid-router";
import { For } from "solid-js";
import { api } from "../api.ts";
import type { History, Lead } from "../funding.ts";
import { FundingDetail } from "../funding-detail.tsx";

const LeadDetail = () => {
  const record = Route.useLoaderData();

  return (
    <For each={[record().row.id]}>
      {() => (
        <FundingDetail
          group="treffer"
          row={record().row}
          today={record().today}
          akten={record().akten}
          history={record().history}
        />
      )}
    </For>
  );
};

export const Route = createFileRoute("/treffer_/$id")({
  component: LeadDetail,
  loader: async ({ params }) => {
    const result = await api<{
      row: Lead;
      today: string;
      akten: { id: string }[];
      history: History[];
    }>(`/treffer/${encodeURIComponent(params.id)}`);
    if (result.ok) return result.data;
    if (result.status === 404) throw notFound();
    throw new Error("Lead unavailable");
  },
});

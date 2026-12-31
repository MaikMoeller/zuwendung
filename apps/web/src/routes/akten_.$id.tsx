import { createFileRoute, notFound } from "@tanstack/solid-router";
import { For } from "solid-js";
import { api } from "../api.ts";
import type { Case, History } from "../funding.ts";
import { FundingDetail } from "../funding-detail.tsx";

const CaseDetail = () => {
  const record = Route.useLoaderData();

  return (
    <For each={[record().row.id]}>
      {() => (
        <FundingDetail
          group="akten"
          row={record().row}
          today={record().today}
          history={record().history}
        />
      )}
    </For>
  );
};

export const Route = createFileRoute("/akten_/$id")({
  component: CaseDetail,
  loader: async ({ params }) => {
    const result = await api<{ row: Case; today: string; history: History[] }>(
      `/akten/${encodeURIComponent(params.id)}`,
    );
    if (result.ok) return result.data;
    if (result.status === 404) throw notFound();
    throw new Error("Case unavailable");
  },
});

import { createFileRoute } from "@tanstack/solid-router";
import { trefferStatuses } from "../../../../packages/foerderung/src/status.ts";
import { listRecords } from "../funding.ts";
import { RecordList } from "../funding-list.tsx";

const statuses = [...trefferStatuses, "all"] as const;
const isStatus = (value: unknown): value is (typeof statuses)[number] =>
  statuses.some((status) => status === value);

const Leads = () => {
  const entries = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <RecordList
      group="treffer"
      rows={entries().rows}
      today={entries().today}
      statuses={statuses}
      status={search().status ?? "neu"}
      onFilter={(status) => {
        if (isStatus(status)) void navigate({ search: { status } });
      }}
    />
  );
};

export const Route = createFileRoute("/treffer")({
  validateSearch: (search) => (isStatus(search.status) ? { status: search.status } : {}),
  loaderDeps: ({ search }) => ({ status: search.status }),
  loader: ({ deps }) => listRecords("treffer", deps.status),
  component: Leads,
});

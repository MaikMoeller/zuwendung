import { createFileRoute } from "@tanstack/solid-router";
import { trefferStatuses } from "../../../../packages/foerderung/src/status.ts";
import { listRecords } from "../funding.ts";
import { RecordList } from "../funding-list.tsx";

const statuses = [...trefferStatuses, "all"] as const;
const isStatus = (value: unknown): value is (typeof statuses)[number] =>
  statuses.some((status) => status === value);

const Leads = () => {
  const entries = Route.useLoaderData();
  const navigate = Route.useNavigate();
  return (
    <RecordList
      group="treffer"
      rows={entries().rows}
      today={entries().today}
      statuses={statuses}
      status={entries().status}
      onFilter={(status) => {
        if (isStatus(status)) void navigate({ search: { status } });
      }}
    />
  );
};

const defaultStatus = "neu";
const filter = (value: unknown) => (isStatus(value) ? value : defaultStatus);

export const Route = createFileRoute("/treffer")({
  validateSearch: (search) => (isStatus(search.status) ? { status: search.status } : {}),
  loaderDeps: ({ search }) => ({ status: filter(search.status) }),
  loader: async ({ deps }) => ({
    ...(await listRecords("treffer", deps.status)),
    status: deps.status,
  }),
  component: Leads,
});

import { createFileRoute } from "@tanstack/solid-router";
import { akteStatuses } from "../../../../packages/foerderung/src/status.ts";
import { listRecords } from "../funding.ts";
import { RecordList } from "../funding-list.tsx";

const statuses = ["active", ...akteStatuses, "all"] as const;
const isStatus = (value: unknown): value is (typeof statuses)[number] =>
  statuses.some((status) => status === value);

const Cases = () => {
  const entries = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <RecordList
      group="akten"
      rows={entries().rows}
      today={entries().today}
      statuses={statuses}
      status={search().status ?? "active"}
      onFilter={(status) => {
        if (isStatus(status)) void navigate({ search: { status } });
      }}
    />
  );
};

export const Route = createFileRoute("/akten")({
  validateSearch: (search) => (isStatus(search.status) ? { status: search.status } : {}),
  loaderDeps: ({ search }) => ({ status: search.status }),
  loader: ({ deps }) => listRecords("akten", deps.status),
  component: Cases,
});

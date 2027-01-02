import { createFileRoute } from "@tanstack/solid-router";
import { akteStatuses } from "../../../../packages/foerderung/src/status.ts";
import { loadError } from "../frame/states.tsx";
import { listRecords } from "../funding.ts";
import { RecordsPage } from "../lists/page.tsx";
import { m } from "../paraglide/messages.js";

const statuses = ["active", ...akteStatuses, "all"] as const;
const isStatus = (value: unknown): value is (typeof statuses)[number] =>
  statuses.some((status) => status === value);
const defaultStatus = "active";

const Cases = () => {
  const entries = Route.useLoaderData();
  const navigate = Route.useNavigate();
  return (
    <RecordsPage
      group="akten"
      rows={entries().rows}
      today={entries().today}
      statuses={statuses}
      first={defaultStatus}
      status={entries().status}
      onFilter={(status) => {
        if (isStatus(status)) void navigate({ search: { status } });
      }}
    />
  );
};

const filter = (value: unknown) => (isStatus(value) ? value : defaultStatus);

export const Route = createFileRoute("/akten")({
  validateSearch: (search) => (isStatus(search.status) ? { status: search.status } : {}),
  loaderDeps: ({ search }) => ({ status: filter(search.status) }),
  loader: async ({ deps }) => ({
    ...(await listRecords("akten", deps.status)),
    status: deps.status,
  }),
  component: Cases,
  errorComponent: loadError(m.load_failed_cases),
});

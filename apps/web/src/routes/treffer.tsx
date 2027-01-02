import { createFileRoute } from "@tanstack/solid-router";
import { trefferStatuses } from "../../../../packages/foerderung/src/status.ts";
import { loadError } from "../frame/states.tsx";
import { listRecords } from "../funding.ts";
import { RecordsPage } from "../lists/page.tsx";
import { m } from "../paraglide/messages.js";

const statuses = [...trefferStatuses, "all"] as const;
const isStatus = (value: unknown): value is (typeof statuses)[number] =>
  statuses.some((status) => status === value);
const defaultStatus = "neu";

const Leads = () => {
  const entries = Route.useLoaderData();
  const navigate = Route.useNavigate();
  return (
    <RecordsPage
      group="treffer"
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

export const Route = createFileRoute("/treffer")({
  validateSearch: (search) => (isStatus(search.status) ? { status: search.status } : {}),
  loaderDeps: ({ search }) => ({ status: filter(search.status) }),
  loader: async ({ deps }) => ({
    ...(await listRecords("treffer", deps.status)),
    status: deps.status,
  }),
  component: Leads,
  errorComponent: loadError(m.load_failed_leads),
});

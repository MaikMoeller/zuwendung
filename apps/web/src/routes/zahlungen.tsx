import { createFileRoute } from "@tanstack/solid-router";
import type { Filters } from "../payments/expenses.tsx";
import { loadPayments, PaymentsPage } from "../payments/page.tsx";

const Payments = () => {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <PaymentsPage
      loaded={data()}
      filters={search()}
      filter={(next) => void navigate({ search: next, replace: true, resetScroll: false })}
    />
  );
};

export const Route = createFileRoute("/zahlungen")({
  component: Payments,
  validateSearch: (search: Record<string, unknown>): Filters => ({
    ...(typeof search.q === "string" && search.q ? { q: search.q } : {}),
    ...(typeof search.year === "number" ? { year: search.year } : {}),
    ...(search.unallocated === true ? { unallocated: true } : {}),
    ...(search.missing === true ? { missing: true } : {}),
  }),
  loader: loadPayments,
  // The page reloads itself. The router only loads when someone opens it.
  staleTime: Number.POSITIVE_INFINITY,
  gcTime: 0,
});

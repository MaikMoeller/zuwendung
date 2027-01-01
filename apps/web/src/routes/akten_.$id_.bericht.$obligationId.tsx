import { createFileRoute } from "@tanstack/solid-router";
import { For } from "solid-js";
import { oncePerVisit } from "../frame/tab-state.ts";
import { loadReport, reportBase } from "../report/load.ts";
import { ReportPage } from "../report/page.tsx";

const Report = () => {
  const data = Route.useLoaderData();
  const params = Route.useParams();
  return (
    <For each={[params().obligationId]}>
      {(id) => <ReportPage akteId={params().id} obligationId={id} data={data()} />}
    </For>
  );
};

export const Route = createFileRoute("/akten_/$id_/bericht/$obligationId")({
  component: Report,
  loader: ({ params }) => loadReport(reportBase(params.id, params.obligationId)),
  // The page reloads itself. The router only loads when someone opens it, never behind typed text.
  staleTime: Number.POSITIVE_INFINITY,
  gcTime: 0,
  shouldReload: oncePerVisit,
});

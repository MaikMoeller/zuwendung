import { createFileRoute } from "@tanstack/solid-router";
import { For } from "solid-js";
import { CasePage, loadCase } from "../deadlines/case-page.tsx";

const CaseDetail = () => {
  const record = Route.useLoaderData();

  return <For each={[record().row.id]}>{() => <CasePage loaded={record()} />}</For>;
};

export const Route = createFileRoute("/akten_/$id")({
  component: CaseDetail,
  loader: ({ params }) => loadCase(params.id),
});

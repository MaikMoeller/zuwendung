import { createFileRoute } from "@tanstack/solid-router";
import { For } from "solid-js";
import { loadProgram } from "../fit/load.ts";
import { ProgramPage } from "../fit/program-page.tsx";

const LeadDetail = () => {
  const record = Route.useLoaderData();

  return <For each={[record().row.id]}>{() => <ProgramPage loaded={record()} />}</For>;
};

export const Route = createFileRoute("/treffer_/$id")({
  component: LeadDetail,
  loader: ({ params }) => loadProgram(params.id),
});

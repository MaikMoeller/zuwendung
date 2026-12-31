import { createFileRoute } from "@tanstack/solid-router";
import { For } from "solid-js";
import { GiverPage } from "../givers/detail.tsx";
import { loadGiver } from "../givers/load.ts";

const GiverDetail = () => {
  const record = Route.useLoaderData();
  return <For each={[record().giver.id]}>{() => <GiverPage loaded={record()} />}</For>;
};

export const Route = createFileRoute("/foerdergeber_/$id")({
  component: GiverDetail,
  loader: ({ params }) => loadGiver(params.id),
});

import { createFileRoute } from "@tanstack/solid-router";
import { For } from "solid-js";
import { loadApplication } from "../antrag/load.ts";
import { ApplicationPage } from "../antrag/page.tsx";
import { oncePerVisit } from "../frame/tab-state.ts";

const Application = () => {
  const data = Route.useLoaderData();
  const params = Route.useParams();
  return <For each={[params().id]}>{(id) => <ApplicationPage akteId={id} data={data()} />}</For>;
};

export const Route = createFileRoute("/akten_/$id_/antrag")({
  component: Application,
  loader: ({ params }) => loadApplication(params.id),
  // The page reloads itself. The router only loads when someone opens it, never behind typed text.
  staleTime: Number.POSITIVE_INFINITY,
  gcTime: 0,
  shouldReload: oncePerVisit,
});

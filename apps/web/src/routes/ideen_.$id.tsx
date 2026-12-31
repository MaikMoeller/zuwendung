import { createFileRoute } from "@tanstack/solid-router";
import { For } from "solid-js";
import { IdeaPage } from "../ideas/detail.tsx";
import { loadIdea } from "../ideas/load.ts";

const IdeaDetail = () => {
  const record = Route.useLoaderData();
  return <For each={[record().idea.id]}>{() => <IdeaPage loaded={record()} />}</For>;
};

export const Route = createFileRoute("/ideen_/$id")({
  component: IdeaDetail,
  loader: ({ params }) => loadIdea(params.id),
});

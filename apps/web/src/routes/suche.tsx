import { createFileRoute } from "@tanstack/solid-router";
import { loadSearch, SearchPage } from "../search/page.tsx";

const Search = () => {
  const loaded = Route.useLoaderData();
  return <SearchPage loaded={loaded()} />;
};

export const Route = createFileRoute("/suche")({
  component: Search,
  loader: loadSearch,
});

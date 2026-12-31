import { createFileRoute } from "@tanstack/solid-router";

const Home = () => {
  const context = Route.useRouteContext();
  return <h1>{context().session?.club}</h1>;
};

export const Route = createFileRoute("/")({ component: Home });

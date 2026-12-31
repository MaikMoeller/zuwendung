import { createFileRoute } from "@tanstack/solid-router";
import { loadProfile, ProfilePage } from "../profile/page.tsx";

const Profile = () => {
  const loaded = Route.useLoaderData();
  return <ProfilePage loaded={loaded()} />;
};

export const Route = createFileRoute("/verein")({ component: Profile, loader: loadProfile });

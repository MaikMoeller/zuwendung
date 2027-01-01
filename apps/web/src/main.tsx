import { render } from "@solidjs/web";
import { createRouter, RouterProvider } from "@tanstack/solid-router";
import { loadError } from "./frame/states.tsx";
import { m } from "./paraglide/messages.js";
import { getLocale } from "./paraglide/runtime.js";
import { routeTree } from "./routeTree.gen.ts";
import "./styles.css";

const router = createRouter({
  routeTree,
  scrollRestoration: true,
  defaultErrorComponent: loadError(m.load_failed),
});

declare module "@tanstack/solid-router" {
  interface Register {
    router: typeof router;
  }
}

document.documentElement.lang = getLocale();
const root = document.getElementById("app");
if (root) render(() => <RouterProvider router={router} />, root);

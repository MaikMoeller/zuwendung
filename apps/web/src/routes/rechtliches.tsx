import { createFileRoute } from "@tanstack/solid-router";
import { linkClass } from "@zuwendung/ui";
import { m } from "../paraglide/messages.js";

const Legal = () => {
  return (
    <section class="mx-auto grid grid-cols-1 w-full max-w-[33rem] gap-4">
      <h1 class="text-balance font-semibold font-title text-[1.75rem]/[2.125rem] wrap-anywhere md:text-2xl">
        {m.legal()}
      </h1>
      <p>{m.legal_license()}</p>
      <p>
        {m.legal_origin()}{" "}
        <a class={linkClass} href="https://github.com/Speicherstadt/soll">
          {m.legal_project()}
        </a>
      </p>
      <p>
        <a class={linkClass} href="https://github.com/MaikMoeller/zuwendung">
          {m.legal_source()}
        </a>
      </p>
    </section>
  );
};
export const Route = createFileRoute("/rechtliches")({ component: Legal });

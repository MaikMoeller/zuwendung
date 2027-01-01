import { createFileRoute } from "@tanstack/solid-router";
import { linkTargetClass, PageHead } from "@zuwendung/ui";
import { m } from "../paraglide/messages.js";

const Legal = () => {
  return (
    <section class="mx-auto grid grid-cols-1 w-full max-w-[33rem]">
      <PageHead title={m.legal()} />
      <div class="grid grid-cols-1 gap-4">
        <p>{m.legal_license()}</p>
        <p>
          {m.legal_origin()}{" "}
          <a class={linkTargetClass} href="https://github.com/Speicherstadt/soll">
            {m.legal_project()}
          </a>
        </p>
        <p>
          <a class={linkTargetClass} href="https://github.com/MaikMoeller/zuwendung">
            {m.legal_source()}
          </a>
        </p>
      </div>
    </section>
  );
};
export const Route = createFileRoute("/rechtliches")({ component: Legal });

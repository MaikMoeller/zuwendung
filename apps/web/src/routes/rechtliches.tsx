import { createFileRoute } from "@tanstack/solid-router";
import { m } from "../paraglide/messages.js";

const Legal = () => {
  return (
    <section class="panel narrow">
      <h1>{m.legal()}</h1>
      <p>{m.legal_license()}</p>
      <p>
        {m.legal_origin()} <a href="https://github.com/Speicherstadt/soll">{m.legal_project()}</a>
      </p>
      <p>
        <a href="https://github.com/MaikMoeller/zuwendung">{m.legal_source()}</a>
      </p>
    </section>
  );
};
export const Route = createFileRoute("/rechtliches")({ component: Legal });

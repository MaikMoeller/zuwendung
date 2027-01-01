import { createFileRoute } from "@tanstack/solid-router";
import { PageHead } from "@zuwendung/ui";
import { createSignal } from "solid-js";
import { guardInputs } from "../frame/guard.ts";
import { FundingForm } from "../funding-form.tsx";
import { m } from "../paraglide/messages.js";

const NewLead = () => {
  const navigate = Route.useNavigate();
  const [dirty, setDirty] = createSignal(false);
  guardInputs(dirty);
  return (
    <section class="grid w-full max-w-[33rem] grid-cols-1">
      <PageHead title={m.new_lead()} />
      <div class="grid grid-cols-1 gap-4">
        <FundingForm
          group="treffer"
          onDirtyChange={setDirty}
          onSaved={async (id) => {
            await navigate({ to: "/treffer/$id", params: { id }, ignoreBlocker: true });
          }}
        />
      </div>
    </section>
  );
};

export const Route = createFileRoute("/treffer_/neu")({ component: NewLead });

import { createFileRoute } from "@tanstack/solid-router";
import { PageHead } from "@zuwendung/ui";
import { createSignal } from "solid-js";
import { guardInputs } from "../frame/guard.ts";
import { FundingForm } from "../funding-form.tsx";
import { m } from "../paraglide/messages.js";

const NewCase = () => {
  const navigate = Route.useNavigate();
  const [dirty, setDirty] = createSignal(false);
  guardInputs(dirty);
  return (
    <section class="grid w-full max-w-[33rem] grid-cols-1 gap-4">
      <PageHead title={m.new_case()} note={m.external_case()} />
      <FundingForm
        group="akten"
        onDirtyChange={setDirty}
        onSaved={async (id) => {
          await navigate({ to: "/akten/$id", params: { id }, ignoreBlocker: true });
        }}
      />
    </section>
  );
};

export const Route = createFileRoute("/akten_/neu")({ component: NewCase });

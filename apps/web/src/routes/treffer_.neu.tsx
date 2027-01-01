import { createFileRoute } from "@tanstack/solid-router";
import { FundingForm } from "../funding-form.tsx";
import { m } from "../paraglide/messages.js";

const NewLead = () => {
  const navigate = Route.useNavigate();
  return (
    <>
      <h1 class="text-balance font-semibold font-title text-[1.75rem]/[2.125rem] wrap-anywhere md:text-2xl">
        {m.new_lead()}
      </h1>
      <FundingForm
        group="treffer"
        onSaved={async (id) => {
          await navigate({ to: "/treffer/$id", params: { id } });
        }}
      />
    </>
  );
};

export const Route = createFileRoute("/treffer_/neu")({ component: NewLead });

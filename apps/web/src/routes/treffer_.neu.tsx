import { createFileRoute } from "@tanstack/solid-router";
import { FundingForm } from "../funding-form.tsx";
import { m } from "../paraglide/messages.js";

const NewLead = () => {
  const navigate = Route.useNavigate();
  return (
    <>
      <h1>{m.new_lead()}</h1>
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

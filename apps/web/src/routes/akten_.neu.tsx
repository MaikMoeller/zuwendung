import { createFileRoute } from "@tanstack/solid-router";
import { FundingForm } from "../funding-form.tsx";
import { m } from "../paraglide/messages.js";

const NewCase = () => {
  const navigate = Route.useNavigate();
  return (
    <>
      <h1>{m.new_case()}</h1>
      <p>{m.external_case()}</p>
      <FundingForm
        group="akten"
        onSaved={async (id) => {
          await navigate({ to: "/akten/$id", params: { id } });
        }}
      />
    </>
  );
};

export const Route = createFileRoute("/akten_/neu")({ component: NewCase });

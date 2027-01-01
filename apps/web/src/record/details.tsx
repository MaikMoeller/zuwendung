import { useNavigate } from "@tanstack/solid-router";
import { Button } from "@zuwendung/ui";
import { createSignal, Show } from "solid-js";
import type { Work } from "../deadlines/work.ts";
import { focus, holdFocus } from "../forms.tsx";
import type { Case, Lead } from "../funding.ts";
import { FundingForm } from "../funding-form.tsx";
import { m } from "../paraglide/messages.js";
import { RecordFacts } from "../record-facts.tsx";

/** The form for the record itself. Menu and page know whether it is open. */
export const createDetails = (work: Work) => {
  const navigate = useNavigate();
  const [editing, setEditing] = createSignal(false);
  const [notice, setNotice] = createSignal("");
  const open = () => {
    setNotice("");
    setEditing(true);
  };
  const close = () => {
    setEditing(false);
    focus("details-edit");
  };
  return {
    editing,
    notice,
    open,
    close,
    /** From the menu: the form takes the focus, so its part of the page must be visible first. */
    openFromMenu: async () => {
      await navigate({
        to: ".",
        search: { bereich: "angaben" } as never,
        replace: true,
        resetScroll: false,
      });
      open();
    },
    saved: async (_id: string, approvalRevoked?: boolean) => {
      const giveFocus = holdFocus();
      // A failed reload is explained by the page itself.
      await work.reload();
      setNotice(approvalRevoked ? `${m.saved()} ${m.approval_revoked_notice()}` : m.saved());
      setEditing(false);
      giveFocus("funding-heading");
    },
  };
};
export type Details = ReturnType<typeof createDetails>;

export const DetailsSection = (props: {
  group: "treffer" | "akten";
  row: Lead | Case;
  today: string;
  details: Details;
  /** A programme can only be edited until someone decides about it. */
  editable: boolean;
}) => (
  <>
    <RecordFacts row={props.row} today={props.today} />
    <Show when={props.editable}>
      <Show
        when={props.details.editing()}
        fallback={
          <Button id="details-edit" onClick={props.details.open}>
            {m.edit_details()}
          </Button>
        }
      >
        <FundingForm
          group={props.group}
          record={props.row}
          onSaved={props.details.saved}
          onCancel={props.details.close}
        />
      </Show>
    </Show>
  </>
);

/** Stands below the head, which shows the new name and gets the focus after saving. */
export const DetailsNotice = (props: { details: Details }) => (
  <p role="status" class="not-empty:mt-2">
    {props.details.notice()}
  </p>
);

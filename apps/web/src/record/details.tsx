import { useNavigate } from "@tanstack/solid-router";
import { Button } from "@zuwendung/ui";
import { createSignal, flush, Show } from "solid-js";
import type { Work } from "../deadlines/work.ts";
import { focus, holdFocus } from "../forms.tsx";
import { giveUp } from "../frame/give-up.tsx";
import type { Case, Lead } from "../funding.ts";
import { FundingForm } from "../funding-form.tsx";
import { m } from "../paraglide/messages.js";
import { RecordFacts } from "../record-facts.tsx";

/** The form for the record itself. Menu and page know whether it is open. */
export const createDetails = (work: Work) => {
  const navigate = useNavigate();
  const [editing, setEditing] = createSignal(false);
  const [notice, setNotice] = createSignal("");
  const [dirty, setDirty] = createSignal(false);
  const input = work.inputs.track(m.edit_details(), {
    dirty,
    typed: () => null,
    discard: () => {
      setDirty(false);
    },
  });
  const open = () => {
    setNotice("");
    setEditing(true);
  };
  const close = async () => {
    if (!(await giveUp(input))) return;
    setEditing(false);
    focus("details-edit");
  };
  return {
    editing,
    notice,
    open,
    close,
    setDirty,
    reload: () => work.reload(),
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
      flush();
      // What was typed while saving is not stored yet and keeps its form.
      if (dirty()) return;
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
    {/* An open form stays, even if somebody else decides about the programme meanwhile. */}
    <Show when={props.editable || props.details.editing()}>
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
          onCancel={() => void props.details.close()}
          onDirtyChange={props.details.setDirty}
          onConflict={props.details.reload}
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

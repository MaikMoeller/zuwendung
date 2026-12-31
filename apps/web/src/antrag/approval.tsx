import { useRouter } from "@tanstack/solid-router";
import { Show } from "solid-js";
import { api } from "../api.ts";
import { focus } from "../forms.tsx";
import { timestampLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { type App, applicationError, blocked, createAction } from "./action.ts";
import { Contents } from "./contents.tsx";
import { UnsavedNotice } from "./form-state.tsx";
import { busyState, Messages, Section } from "./parts.tsx";
import type { Draft, Packet, Preview } from "./types.ts";

export const ApprovalSection = (props: {
  app: App;
  draft: Draft;
  preview: Preview;
  packet: Packet | null;
  lost: boolean;
  approved: () => void;
}) => {
  const router = useRouter();
  const action = createAction();
  const send = (method: "POST" | "DELETE", checksum: string, done: string) =>
    action.run(async () => {
      const result = await api(`${props.app.base}/freigabe`, method, { checksum });
      if (!result.ok) {
        if (result.status === 409) await router.invalidate();
        action.setError(applicationError(result.error));
        return false;
      }
      if (method === "POST") props.approved();
      await router.invalidate();
      action.setNotice(done);
      focus("vorschau");
      return true;
    });
  const approve = () => {
    if (blocked(props.app)) {
      action.setNotice("");
      return void action.setError(m.unsaved_block());
    }
    if (props.preview.openPoints.length) {
      action.setNotice("");
      return void action.setError(m.open_points_error());
    }
    void send("POST", props.preview.checksum, m.approval_saved());
  };
  // Once approved, show exactly the stored version that will be sent.
  const approved = () => (props.draft.approval ? props.packet : null);
  const view = () => approved() ?? props.preview;
  const checksum = () => `?checksum=${encodeURIComponent(view().checksum)}`;
  const path = () => `/api${props.app.base}${approved() ? "/paket" : "/vorschau"}/pdf`;
  const filePath = (id: string) =>
    approved()
      ? `/api${props.app.base}/paket/dateien/${encodeURIComponent(id)}${checksum()}`
      : `/api${props.app.base}/dateien/${encodeURIComponent(id)}`;
  return (
    <Section id="vorschau" title={m.preview_title()}>
      <p class="hint">{m.preview_hint()}</p>
      <Contents view={view()} pdfHref={path() + checksum()} fileHref={filePath} />
      <UnsavedNotice app={props.app} focusId="vorschau" />
      <Show
        when={props.draft.approval}
        fallback={
          <>
            <Show when={props.lost}>
              <p class="error">{m.approval_revoked_notice()}</p>
            </Show>
            <p>{m.approval_none()}</p>
            <button
              type="button"
              class="primary"
              aria-disabled={
                action.busy() || blocked(props.app) || props.preview.openPoints.length
                  ? "true"
                  : "false"
              }
              onClick={approve}
            >
              {m.approve_version()}
            </button>
          </>
        }
      >
        {(approval) => (
          <>
            <p>
              <strong>
                {m.approval_by({
                  name: approval().actorName,
                  date: timestampLabel(approval().approvedAt),
                })}
              </strong>
            </p>
            <button
              type="button"
              aria-disabled={busyState(action)}
              onClick={() => void send("DELETE", approval().checksum, m.approval_removed())}
            >
              {m.revoke_approval()}
            </button>
          </>
        )}
      </Show>
      <Messages action={action} />
    </Section>
  );
};

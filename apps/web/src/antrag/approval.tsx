import { useRouter } from "@tanstack/solid-router";
import { Show } from "solid-js";
import { api } from "../api.ts";
import { focus } from "../forms.tsx";
import { timestampLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { type App, applicationError, createAction } from "./action.ts";
import { Contents } from "./contents.tsx";
import { busyState, Messages, Section } from "./parts.tsx";
import type { Draft, Preview } from "./types.ts";

export const ApprovalSection = (props: {
  app: App;
  draft: Draft;
  preview: Preview;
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
    if (props.preview.openPoints.length) {
      action.setNotice("");
      return void action.setError(m.open_points_error());
    }
    void send("POST", props.preview.checksum, m.approval_saved());
  };
  const pdfHref = () =>
    `/api${props.app.base}/vorschau/pdf?checksum=${encodeURIComponent(props.preview.checksum)}`;
  return (
    <Section id="vorschau" title={m.preview_title()}>
      <p class="hint">{m.preview_hint()}</p>
      <Contents
        view={props.preview}
        pdfHref={pdfHref()}
        fileHref={(id) => `/api${props.app.base}/dateien/${encodeURIComponent(id)}`}
      />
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
              aria-disabled={action.busy() || props.preview.openPoints.length ? "true" : "false"}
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

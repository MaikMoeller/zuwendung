import { Button, errorClass, hintClass } from "@zuwendung/ui";
import { type Component, Show } from "solid-js";
import { api } from "../api.ts";
import { ask } from "../frame/ask.tsx";
import { timestampLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { type App, blocked, blockedText, createAction, rejected } from "./action.ts";
import { UnsavedNotice } from "./form-state.tsx";
import { busyState, Messages, Section } from "./parts.tsx";
import type { Approval, ContentsProps, Sealed } from "./types.ts";

export const ApprovalSection = <V extends Sealed>(props: {
  app: App;
  approval: Approval | null;
  preview: V;
  packet: (V & { approval: Approval }) | null;
  lost: boolean;
  approved: () => void;
  Contents: Component<ContentsProps<V>>;
  /** Where an attachment can be read before anything is approved. */
  draftFile?: (id: string) => string;
}) => {
  const action = createAction();
  const send = (method: "POST" | "DELETE", checksum: string, done: string) =>
    action.run(async () => {
      const result = await api(`${props.app.base}/freigabe`, method, { checksum });
      if (!result.ok) {
        action.setError(await rejected(props.app, result));
        return false;
      }
      if (method === "POST") props.approved();
      if (!(await props.app.reload())) {
        action.setError(m.saved_not_loaded());
        return false;
      }
      action.setNotice(done);
      props.app.focus("vorschau");
      return true;
    });
  const approve = () => {
    if (blocked(props.app)) {
      action.setNotice("");
      return void action.setError(blockedText(props.app));
    }
    if (props.preview.openPoints.length) {
      action.setNotice("");
      return void action.setError(m.open_points_error());
    }
    void send("POST", props.preview.checksum, m.approval_saved());
  };
  const revoke = async (checksum: string) => {
    if (await ask(m.approval_revoke_confirm(), m.revoke_approval()))
      void send("DELETE", checksum, m.approval_removed());
  };
  // Once approved, show exactly the stored version that will be sent.
  const approved = () => (props.approval ? props.packet : null);
  const view = () => approved() ?? props.preview;
  const checksum = () => `?checksum=${encodeURIComponent(view().checksum)}`;
  const path = () => `/api${props.app.base}${approved() ? "/paket" : "/vorschau"}/pdf`;
  const filePath = (id: string) =>
    approved()
      ? `/api${props.app.base}/paket/dateien/${encodeURIComponent(id)}${checksum()}`
      : (props.draftFile?.(id) ?? `/api${props.app.base}/dateien/${encodeURIComponent(id)}`);
  return (
    <Section id="vorschau" title={m.preview_title()}>
      <p class={hintClass}>{m.preview_hint()}</p>
      <props.Contents view={view()} pdfHref={path() + checksum()} fileHref={filePath} />
      <UnsavedNotice app={props.app} focusId="vorschau" />
      <Show
        when={props.approval}
        fallback={
          <>
            <Show when={props.lost}>
              <p class={errorClass}>{props.app.words.revoked()}</p>
            </Show>
            <p>
              <strong>{m.approval_none()}</strong> {m.approval_effect()}
            </p>
            <Show when={props.preview.openPoints.length}>
              {(count) => (
                <p>
                  {count() === 1 ? m.release_blocked_one() : m.release_blocked({ count: count() })}
                </p>
              )}
            </Show>
            <Show when={props.app.outdated()}>
              <p>{m.outdated_block()}</p>
            </Show>
            <Button
              type="button"
              variant="primary"
              aria-disabled={
                action.busy() || blocked(props.app) || props.preview.openPoints.length
                  ? "true"
                  : "false"
              }
              onClick={approve}
            >
              {m.approve_version()}
            </Button>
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
            <Button
              aria-disabled={busyState(action)}
              onClick={() => void revoke(approval().checksum)}
            >
              {m.revoke_approval()}
            </Button>
          </>
        )}
      </Show>
      <Messages action={action} />
    </Section>
  );
};

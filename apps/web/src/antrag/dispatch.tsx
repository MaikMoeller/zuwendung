import { useRouter } from "@tanstack/solid-router";
import { Show } from "solid-js";
import { api } from "../api.ts";
import { focus } from "../forms.tsx";
import { timestampLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { type App, applicationError, createAction } from "./action.ts";
import { busyState, Messages, Section } from "./parts.tsx";
import type { Draft, Packet, Submission } from "./types.ts";

const Sent = (props: { submission: Submission; recipient: string }) => (
  <>
    <p>
      <strong>
        {m.sent_on({
          date: timestampLabel(props.submission.submittedAt ?? props.submission.startedAt),
          name: props.submission.actorName,
        })}
      </strong>
    </p>
    <p class="record-text">
      {m.recipient()}: {props.recipient}
    </p>
    <Show when={props.submission.messageId}>
      <p class="record-text hint">
        {m.message_id()}: {props.submission.messageId}
      </p>
    </Show>
    <Show when={props.submission.copyStatus === "failed"}>
      <p class="error">{m.copy_failed()}</p>
    </Show>
    <Show when={props.submission.copyStatus === "pending"}>
      <p class="hint">{m.copy_pending()}</p>
    </Show>
  </>
);

const createDispatch = (app: App) => {
  const router = useRouter();
  const action = createAction();
  const post = (path: string, body: object, pending: string) =>
    action.run(async () => {
      action.setNotice(pending);
      const result = await api<{ submission: Submission }>(`${app.base}${path}`, "POST", body);
      // A lost connection leaves the outcome open, so always show the stored state.
      await router.invalidate();
      action.setNotice("");
      focus("versand");
      if (!result.ok) {
        action.setError(applicationError(result.error));
        return false;
      }
      const { status } = result.data.submission;
      action.setNotice(
        status === "sent"
          ? m.delivery_sent()
          : status === "failed"
            ? m.delivery_failed()
            : m.delivery_uncertain(),
      );
      return true;
    });
  return { action, post, reload: () => router.invalidate() };
};

export const DispatchSection = (props: { app: App; draft: Draft; packet: Packet | null }) => {
  const { action, post, reload } = createDispatch(props.app);
  const submission = () => props.draft.submission;
  const status = () => submission()?.status;
  const way = () => {
    const current = props.packet?.way ?? props.draft.way;
    return current?.kind === "email" ? current : undefined;
  };
  const sendable = () =>
    props.draft.status === "entwurf" &&
    props.draft.mailEnabled &&
    (!status() || status() === "failed");
  const send = () => {
    const packet = props.packet;
    const mail = packet?.way?.kind === "email" ? packet.way : undefined;
    if (!packet || !mail) {
      action.setNotice("");
      return void action.setError(m.approval_required_error());
    }
    if (!window.confirm(m.send_confirm({ recipient: mail.recipient, subject: mail.subject })))
      return;
    void post(
      "/versand",
      { checksum: packet.approval.checksum, confirmed: true },
      m.delivery_sending(),
    );
  };
  const resolve = (arrived: boolean) => {
    const attempt = submission();
    if (!attempt) return;
    if (!window.confirm(arrived ? m.arrived_confirm() : m.not_arrived_confirm())) return;
    void post("/versand/klaerung", { attemptId: attempt.id, arrived }, "");
  };
  return (
    <Section id="versand" title={m.dispatch_title()}>
      <Show when={!props.draft.mailEnabled && status() !== "sent"}>
        <p>{m.mail_disabled()}</p>
      </Show>
      <Show when={status() === "sent" && submission()}>
        {(sent) => <Sent submission={sent()} recipient={way()?.recipient ?? ""} />}
      </Show>
      <Show when={status() === "sending"}>
        <p>{m.delivery_sending()}</p>
        <button type="button" onClick={() => void reload()}>
          {m.reload_state()}
        </button>
      </Show>
      <Show when={status() === "uncertain"}>
        <p class="error">{m.delivery_uncertain()}</p>
        <div class="record-actions">
          <button type="button" aria-disabled={busyState(action)} onClick={() => resolve(true)}>
            {m.arrived()}
          </button>
          <button type="button" aria-disabled={busyState(action)} onClick={() => resolve(false)}>
            {m.not_arrived()}
          </button>
        </div>
      </Show>
      <Show when={status() === "failed"}>
        <p class="error">{m.delivery_failed()}</p>
      </Show>
      <Show when={sendable()}>
        <Show when={!props.draft.approval}>
          <p>{m.send_needs_approval()}</p>
        </Show>
        <button
          type="button"
          class="primary"
          aria-disabled={action.busy() || !props.draft.approval ? "true" : "false"}
          onClick={send}
        >
          {m.send_application()}
        </button>
      </Show>
      <Messages action={action} />
    </Section>
  );
};

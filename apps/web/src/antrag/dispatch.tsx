import { useRouter } from "@tanstack/solid-router";
import { Show } from "solid-js";
import { api } from "../api.ts";
import { focus } from "../forms.tsx";
import { timestampLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { type App, applicationError, blocked, createAction } from "./action.ts";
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

const outcome = ({ status, resolvedBy }: Submission) =>
  ({
    sent: m.delivery_sent,
    sending: m.delivery_sending,
    uncertain: m.delivery_uncertain,
    // A person settled this one, so the app cannot claim that nothing went out.
    failed: resolvedBy ? m.delivery_not_arrived : m.delivery_failed,
  })[status]();
const stateOf = (submission: Submission | null) => `${submission?.id} ${submission?.status}`;

const createDispatch = (app: App, submission: () => Submission | null) => {
  const router = useRouter();
  const action = createAction();
  const changed = async (before: string) => {
    const draft = await api<Draft>(app.base);
    return draft.ok && stateOf(draft.data.submission) !== before ? draft.data.submission : null;
  };
  const post = (path: string, body: object, pending: string) =>
    action.run(async () => {
      action.setNotice(pending);
      const before = stateOf(submission());
      const result = await api<{ submission: Submission }>(`${app.base}${path}`, "POST", body);
      // A lost connection leaves the outcome open, so ask for the stored state.
      const latest = result.ok ? result.data.submission : await changed(before);
      await router.invalidate();
      action.setNotice("");
      focus("versand");
      if (!result.ok && !latest) {
        action.setError(applicationError(result.error));
        return false;
      }
      if (latest) action.setNotice(outcome(latest));
      return true;
    });
  return { action, post, reload: () => router.invalidate() };
};

export const DispatchSection = (props: { app: App; draft: Draft; packet: Packet | null }) => {
  const { action, post, reload } = createDispatch(props.app, () => props.draft.submission);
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
  // An older attempt says nothing about a version that was approved later.
  const failure = () => {
    const attempt = submission();
    return attempt?.status === "failed" && attempt.snapshotId === props.draft.approval?.id
      ? attempt
      : null;
  };
  const messages = {
    error: action.error,
    notice: () => (status() === "failed" && !failure() && !action.busy() ? "" : action.notice()),
  };
  const send = () => {
    if (blocked(props.app)) {
      action.setNotice("");
      return void action.setError(m.unsaved_block());
    }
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
      <Show when={failure()}>{(attempt) => <p class="error">{outcome(attempt())}</p>}</Show>
      <Show when={sendable()}>
        <Show when={!props.draft.approval}>
          <p>{m.send_needs_approval()}</p>
        </Show>
        <Show when={props.draft.approval && props.app.inputs.unsaved()}>
          <p>{m.unsaved_block()}</p>
        </Show>
        <button
          type="button"
          class="primary"
          aria-disabled={
            action.busy() || blocked(props.app) || !props.draft.approval ? "true" : "false"
          }
          onClick={send}
        >
          {m.send_application()}
        </button>
      </Show>
      <Messages action={messages} />
    </Section>
  );
};

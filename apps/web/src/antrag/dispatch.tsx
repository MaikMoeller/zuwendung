import { createSignal, Show, untrack } from "solid-js";
import { api } from "../api.ts";
import { focus } from "../forms.tsx";
import { timestampLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { type App, applicationError, blocked, blockedText, createAction } from "./action.ts";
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
/** Messages about a delivery only hold for the state they were written for. */
const stateOf = ({ submission, approval }: Draft) =>
  `${submission?.id} ${submission?.status} ${approval?.id}`;

const createDispatch = (app: App, draft: () => Draft) => {
  const action = createAction();
  const [about, setAbout] = createSignal("");
  const say = (kind: "error" | "notice", text: string) => {
    setAbout(stateOf(untrack(draft)));
    action.setError(kind === "error" ? text : "");
    action.setNotice(kind === "notice" ? text : "");
  };
  const post = (path: string, body: object, pending: string) =>
    action.run(async () => {
      say("notice", pending);
      const attemptOf = ({ submission }: Draft) => `${submission?.id} ${submission?.status}`;
      const before = attemptOf(untrack(draft));
      const result = await api<{ submission: Submission }>(`${app.base}${path}`, "POST", body);
      const loaded = await app.reload();
      // A lost connection leaves the outcome open, so the stored state decides.
      const stored = untrack(draft);
      const latest = result.ok
        ? result.data.submission
        : attemptOf(stored) !== before
          ? stored.submission
          : null;
      if (latest) say("notice", outcome(latest));
      else if (!result.ok)
        say("error", loaded ? applicationError(result.error) : m.outdated_block());
      focus("versand");
      return latest !== null;
    });
  const current = (text: () => string) => () => (about() === stateOf(draft()) ? text() : "");
  const messages = { error: current(action.error), notice: current(action.notice) };
  return { action, messages, post, say };
};

export const DispatchSection = (props: { app: App; draft: Draft; packet: Packet | null }) => {
  const { action, messages, post, say } = createDispatch(props.app, () => props.draft);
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
  const send = () => {
    if (blocked(props.app)) return say("error", blockedText(props.app));
    const packet = props.packet;
    const mail = packet?.way?.kind === "email" ? packet.way : undefined;
    if (!packet || !mail) return say("error", m.approval_required_error());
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
        <button type="button" onClick={() => void props.app.reload()}>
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

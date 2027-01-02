import { actionsClass, Button, errorClass, hintClass, typedTextClass } from "@zuwendung/ui";
import { createSignal, Show, untrack } from "solid-js";
import { api } from "../api.ts";
import { ErrorMessage } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { timestampLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { type App, applicationError, blocked, blockedText, createAction } from "./action.ts";
import { busyState, Section } from "./parts.tsx";
import type { Approval, Delivery, Submission } from "./types.ts";
import type { Words } from "./words.ts";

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
    <p class={typedTextClass}>
      {m.recipient()}: {props.recipient}
    </p>
    <Show when={props.submission.messageId}>
      <p class={`${hintClass} ${typedTextClass}`}>
        {m.message_id()}: {props.submission.messageId}
      </p>
    </Show>
    <Show when={props.submission.copyStatus === "failed"}>
      <p class={errorClass}>{m.copy_failed()}</p>
    </Show>
    <Show when={props.submission.copyStatus === "pending"}>
      <p class={hintClass}>{m.copy_pending()}</p>
    </Show>
  </>
);

const outcomes = (words: Words, { status, resolvedBy }: Submission) =>
  ({
    sent: words.sent,
    sending: words.sending,
    uncertain: m.delivery_uncertain,
    // A person settled this one, so the app cannot claim that nothing went out.
    failed: resolvedBy ? m.delivery_not_arrived : m.delivery_failed,
  })[status]();
type Outcome = { text: string; bad: boolean };
const outcome = (words: Words, submission: Submission): Outcome => ({
  text: outcomes(words, submission),
  bad: submission.status === "uncertain" || submission.status === "failed",
});
/** An older failure says nothing about a version that was approved later. */
const storedOutcome = (words: Words, { submission, approval }: Delivery) =>
  submission && (submission.status !== "failed" || submission.snapshotId === approval?.id)
    ? outcome(words, submission)
    : null;
/** Messages about a delivery only hold for the state they were written for. */
const stateOf = ({ submission, approval }: Delivery) =>
  `${submission?.id} ${submission?.status} ${approval?.id}`;

const createDispatch = (app: App, draft: () => Delivery) => {
  const action = createAction();
  const [about, setAbout] = createSignal("");
  // What is known about the delivery before the page could load it.
  const [ahead, setAhead] = createSignal<Outcome | null>(null);
  const current = () => about() === stateOf(draft());
  const early = () => (current() ? ahead() : null);
  // A message about a blocked click leaves what is known about the delivery in place.
  const say = (error: string, known = untrack(early)) => {
    setAbout(stateOf(untrack(draft)));
    action.setError(error);
    setAhead(known);
  };
  const post = (path: string, body: object, pending: Outcome | null) =>
    action.run(async () => {
      say("", pending);
      const attemptOf = ({ submission }: Delivery) => `${submission?.id} ${submission?.status}`;
      const before = attemptOf(untrack(draft));
      const result = await api<{ submission: Submission }>(`${app.base}${path}`, "POST", body);
      const loaded = await app.reload();
      // A lost connection leaves the outcome open, so the stored state decides whenever it is known.
      const settled = result.ok || attemptOf(untrack(draft)) !== before;
      if (result.ok) say("", loaded ? null : outcome(app.words, result.data.submission));
      else if (loaded) say(settled ? "" : applicationError(result.error), null);
      // Nobody knows what happened, so an older outcome must not look like the answer.
      else say(m.outdated_block(), { text: "", bad: false });
      app.focus("versand");
      return settled;
    });
  const error = () => (current() ? action.error() : "");
  const known = () => early() ?? storedOutcome(app.words, draft());
  return { action, error, known, post, say };
};

export const DispatchSection = (props: {
  app: App;
  draft: Delivery;
  /** False once the thing can no longer be sent. */
  open: boolean;
  packet: { way: Delivery["way"]; approval: Approval } | null;
}) => {
  const { action, error, known, post, say } = createDispatch(props.app, () => props.draft);
  const submission = () => props.draft.submission;
  const status = () => submission()?.status;
  const way = () => {
    const current = props.packet?.way ?? props.draft.way;
    return current?.kind === "email" ? current : undefined;
  };
  const sendable = () =>
    props.open && props.draft.mailEnabled && (!status() || status() === "failed");
  const send = async () => {
    if (blocked(props.app)) return say(blockedText(props.app));
    const packet = props.packet;
    const mail = packet?.way?.kind === "email" ? packet.way : undefined;
    if (!packet || !mail) return say(m.approval_required_error());
    if (
      !(await ask(
        props.app.words.sendConfirm({ recipient: mail.recipient, subject: mail.subject }),
        m.send_action(),
      ))
    )
      return;
    void post(
      "/versand",
      { checksum: packet.approval.checksum, confirmed: true },
      { text: props.app.words.sending(), bad: false },
    );
  };
  const resolve = async (arrived: boolean) => {
    const attempt = submission();
    if (!attempt) return;
    if (
      !(await ask(
        arrived ? props.app.words.arrivedConfirm() : m.not_arrived_confirm(),
        m.confirm_action(),
      ))
    )
      return;
    void post("/versand/klaerung", { attemptId: attempt.id, arrived }, null);
  };
  return (
    <Section id="versand" title={m.dispatch_title()}>
      <p role="status" class={known()?.bad ? errorClass : undefined}>
        {known()?.text ?? ""}
      </p>
      <Show when={!props.draft.mailEnabled && status() !== "sent"}>
        <p>{m.mail_disabled()}</p>
      </Show>
      <Show when={status() === "sent" && submission()}>
        {(sent) => <Sent submission={sent()} recipient={way()?.recipient ?? ""} />}
      </Show>
      <Show when={status() === "sending"}>
        <Button onClick={() => void props.app.reload()}>{m.reload_state()}</Button>
      </Show>
      <Show when={status() === "uncertain"}>
        <div class={actionsClass}>
          <Button aria-disabled={busyState(action)} onClick={() => resolve(true)}>
            {m.arrived()}
          </Button>
          <Button aria-disabled={busyState(action)} onClick={() => resolve(false)}>
            {m.not_arrived()}
          </Button>
        </div>
      </Show>
      <Show when={sendable()}>
        <Show when={!props.draft.approval}>
          <p>{props.app.words.sendNeedsApproval()}</p>
        </Show>
        <Show when={props.draft.approval && props.app.inputs.blocking()}>
          <p>{m.unsaved_block()}</p>
        </Show>
        <Button
          type="button"
          variant={props.draft.approval ? "primary" : "outline"}
          aria-disabled={
            action.busy() || blocked(props.app) || !props.draft.approval ? "true" : "false"
          }
          onClick={send}
        >
          {props.app.words.send()}
        </Button>
      </Show>
      <ErrorMessage text={error()} />
    </Section>
  );
};

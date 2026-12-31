import { useRouter } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { createAction } from "../antrag/action.ts";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { api } from "../api.ts";
import { focus } from "../forms.tsx";
import { timestampLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import type { Health, Mail, Status } from "./types.ts";

const health: Record<Health, () => string> = {
  off: m.health_off,
  ok: m.health_ok,
  problem: m.health_problem,
};

const MailEntry = (props: { mail: Mail; busy: "true" | "false"; confirm: () => void }) => (
  <li class="entry">
    <h3 class="record-text">{props.mail.subject}</h3>
    <p class="hint">
      {props.mail.kind === "morgen" ? m.mail_daily() : m.mail_weekly()} ·{" "}
      {timestampLabel(props.mail.createdAt)}
    </p>
    <p class="error">{props.mail.status === "failed" ? m.mail_failed() : m.mail_uncertain()}</p>
    <p class="record-text">{props.mail.body}</p>
    <Show when={props.mail.status === "uncertain"}>
      <button type="button" aria-disabled={props.busy} onClick={props.confirm}>
        {m.mail_confirm({ subject: props.mail.subject })}
      </button>
    </Show>
  </li>
);

export const Channels = (props: { status: Status }) => {
  const router = useRouter();
  const action = createAction();
  const confirm = async (mail: Mail) => {
    const done = await action.run(async () => {
      const path = `/erinnerungen/${encodeURIComponent(mail.id)}/bestaetigen`;
      const result = await api(path, "POST", {});
      if (!result.ok) {
        // Someone else may have confirmed it already.
        if (result.status === 404 || result.status === 409) await router.invalidate();
        action.setError(result.status === 401 ? m.session_expired() : m.error_generic());
        return false;
      }
      await router.invalidate();
      action.setNotice(m.mail_confirmed());
      return true;
    });
    if (done) focus("versand");
  };
  return (
    <Section id="versand" title={m.channels_title()}>
      <dl class="facts">
        <div>
          <dt>{m.channel_mail()}</dt>
          <dd>{health[props.status.mail]()}</dd>
        </div>
        <div>
          <dt>{m.channel_calendar()}</dt>
          <dd>{health[props.status.calendar]()}</dd>
        </div>
        <Show when={props.status.lastSentAt}>
          {(at) => (
            <div>
              <dt>{m.mail_last()}</dt>
              <dd>{timestampLabel(at())}</dd>
            </div>
          )}
        </Show>
      </dl>
      <Show when={props.status.mails.length}>
        <ul class="entry-list">
          <For each={props.status.mails} keyed={(mail) => mail.id}>
            {(mail) => (
              <MailEntry
                mail={mail()}
                busy={busyState(action)}
                confirm={() => void confirm(mail())}
              />
            )}
          </For>
        </ul>
      </Show>
      <Messages action={action} />
    </Section>
  );
};

import { useRouter } from "@tanstack/solid-router";
import { Button, List, SectionHead } from "@zuwendung/ui";
import { For, Show } from "solid-js";
import { createAction } from "../antrag/action.ts";
import { busyState } from "../antrag/parts.tsx";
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
  <li class="grid grid-cols-1 gap-1 px-4 py-3">
    <h3 class="font-semibold">{props.mail.subject}</h3>
    <p class="text-muted-foreground text-sm">
      {props.mail.kind === "morgen" ? m.mail_daily() : m.mail_weekly()} ·{" "}
      {timestampLabel(props.mail.createdAt)}
    </p>
    <p class="font-medium text-danger text-sm">
      {props.mail.status === "failed" ? m.mail_failed() : m.mail_uncertain()}
    </p>
    <p class="whitespace-pre-wrap text-sm">{props.mail.body}</p>
    <Show when={props.mail.status === "uncertain"}>
      <div class="mt-2">
        <Button aria-disabled={props.busy} onClick={props.confirm}>
          {m.mail_confirm({ subject: props.mail.subject })}
        </Button>
      </div>
    </Show>
  </li>
);

const Fact = (props: { name: string; problem?: boolean; children: string }) => (
  <div>
    <dt class="text-muted-foreground text-sm">{props.name}</dt>
    <dd class={props.problem ? "font-medium text-danger" : "font-medium"}>{props.children}</dd>
  </div>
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
    <section aria-labelledby="versand">
      <SectionHead id="versand" title={m.channels_title()} />
      <dl class="mb-3 grid gap-x-6 gap-y-3 sm:grid-cols-3">
        <Fact name={m.channel_mail()} problem={props.status.mail === "problem"}>
          {health[props.status.mail]()}
        </Fact>
        <Fact name={m.channel_calendar()} problem={props.status.calendar === "problem"}>
          {health[props.status.calendar]()}
        </Fact>
        <Show when={props.status.lastSentAt}>
          {(at) => <Fact name={m.mail_last()}>{timestampLabel(at())}</Fact>}
        </Show>
      </dl>
      <Show when={props.status.mails.length}>
        <List>
          <For each={props.status.mails} keyed={(mail) => mail.id}>
            {(mail) => (
              <MailEntry
                mail={mail()}
                busy={busyState(action)}
                confirm={() => void confirm(mail())}
              />
            )}
          </For>
        </List>
      </Show>
      <Show when={action.error()}>
        <p role="alert" class="mt-2 text-danger text-sm">
          {action.error()}
        </p>
      </Show>
      <p role="status" class="mt-2 text-sm">
        {action.notice()}
      </p>
    </section>
  );
};

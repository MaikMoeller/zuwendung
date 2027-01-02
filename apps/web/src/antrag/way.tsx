import { controlClass, formClass, labelClass, SaveButton } from "@zuwendung/ui";
import { Show } from "solid-js";
import { ask } from "../frame/ask.tsx";
import { m } from "../paraglide/messages.js";
import { type App, createChange } from "./action.ts";
import { createField, createForm, sameTrimmed } from "./field.ts";
import { FormState } from "./form-state.tsx";
import { Messages, Section } from "./parts.tsx";
import type { Draft } from "./types.ts";

const wayLabels: Record<string, () => string> = {
  email: m.way_email,
  portal: m.way_portal,
  post: m.way_post,
};
const wayLabel = (kind: string) => wayLabels[kind]?.() ?? "";

export const WaySection = (props: { app: App; draft: Pick<Draft, "way"> }) => {
  const action = createChange(props.app);
  const way = () => props.draft.way;
  const email = () => {
    const current = way();
    return current?.kind === "email" ? current : undefined;
  };
  const stored = {
    kind: () => way()?.kind ?? "",
    recipient: () => email()?.recipient ?? "",
    url: () => {
      const current = way();
      return current?.kind === "portal" ? current.url : "";
    },
  };
  const { track } = props.app.inputs;
  const kind = track(m.way_label(), createField<string>(stored.kind, undefined, wayLabel));
  const recipient = track(m.recipient(), createField(stored.recipient, sameTrimmed));
  const url = track(m.portal_url(), createField(stored.url, sameTrimmed));
  const form = createForm({ kind, recipient, url });
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = form.values();
    // The cover letter belongs to the email way and is gone after the change.
    const leaving = email() && sent.kind !== "email" && !form.conflict();
    if (leaving && !(await ask(m.way_change_confirm(), m.change_action()))) return;
    const next =
      sent.kind === "email"
        ? {
            kind: "email",
            recipient: sent.recipient.trim(),
            subject: email()?.subject ?? "",
            body: email()?.body ?? "",
          }
        : sent.kind === "portal"
          ? { kind: "portal", url: sent.url.trim() }
          : sent.kind === "post"
            ? { kind: "post" }
            : null;
    await action.change(
      "/weg",
      "PUT",
      { way: next },
      { conflict: form.conflict, settle: () => form.settle(sent) },
    );
  };
  return (
    <Section id="weg" title={m.way_title()}>
      <form class={formClass} onSubmit={submit}>
        <label class={labelClass}>
          {m.way_label()}
          <select
            class={controlClass}
            value={kind.value()}
            onChange={(event) => kind.set(event.currentTarget.value)}
          >
            <option value="">{m.choose()}</option>
            <option value="email">{m.way_email()}</option>
            <option value="portal">{m.way_portal()}</option>
            <option value="post">{m.way_post()}</option>
          </select>
        </label>
        <Show when={kind.value() === "email"}>
          <label class={labelClass}>
            {m.recipient()}
            <input
              class={controlClass}
              type="email"
              maxlength={254}
              spellcheck={false}
              autocapitalize="off"
              value={recipient.value()}
              onInput={(event) => recipient.set(event.currentTarget.value)}
            />
          </label>
        </Show>
        <Show when={kind.value() === "portal"}>
          <label class={labelClass}>
            {m.portal_url()}
            <input
              class={controlClass}
              type="url"
              maxlength={2048}
              spellcheck={false}
              value={url.value()}
              onInput={(event) => url.set(event.currentTarget.value)}
            />
          </label>
        </Show>
        <FormState
          focusId="weg"
          entries={[
            { label: m.way_label(), field: kind, stored: () => wayLabel(stored.kind()) },
            { label: m.recipient(), field: recipient, stored: stored.recipient },
            { label: m.portal_url(), field: url, stored: stored.url },
          ]}
        />
        <SaveButton
          variant="outline"
          label={m.way_save()}
          busyLabel={m.saving()}
          busy={action.busy()}
        />
        <Messages action={action} />
      </form>
    </Section>
  );
};

export const CoverSection = (props: { app: App; draft: Pick<Draft, "way"> }) => {
  const action = createChange(props.app);
  const email = () => {
    const current = props.draft.way;
    return current?.kind === "email" ? current : undefined;
  };
  const stored = { subject: () => email()?.subject ?? "", body: () => email()?.body ?? "" };
  const subject = props.app.inputs.track(m.subject(), createField(stored.subject));
  const body = props.app.inputs.track(m.cover_body(), createField(stored.body));
  const form = createForm({ subject, body });
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = form.values();
    await action.change("/anschreiben", "PUT", sent, {
      conflict: form.conflict,
      settle: () => form.settle(sent),
    });
  };
  return (
    <Section id="anschreiben" title={m.cover_title()}>
      <form class={formClass} onSubmit={submit}>
        <label class={labelClass}>
          {m.subject()}
          <input
            class={controlClass}
            type="text"
            maxlength={200}
            value={subject.value()}
            onInput={(event) => subject.set(event.currentTarget.value)}
          />
        </label>
        <label class={labelClass}>
          {m.cover_body()}
          <textarea
            class={controlClass}
            rows={8}
            maxlength={12000}
            value={body.value()}
            onInput={(event) => body.set(event.currentTarget.value)}
          />
        </label>
        <FormState
          focusId="anschreiben"
          entries={[
            { label: m.subject(), field: subject, stored: stored.subject },
            { label: m.cover_body(), field: body, stored: stored.body },
          ]}
        />
        <SaveButton
          variant="outline"
          label={m.cover_save()}
          busyLabel={m.saving()}
          busy={action.busy()}
        />
        <Messages action={action} />
      </form>
    </Section>
  );
};

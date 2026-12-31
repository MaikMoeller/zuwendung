import { Show } from "solid-js";
import { m } from "../paraglide/messages.js";
import { type App, createChange } from "./action.ts";
import { createField } from "./field.ts";
import { busyState, Messages, Section } from "./parts.tsx";
import type { Draft } from "./types.ts";

export const WaySection = (props: { app: App; draft: Draft }) => {
  const action = createChange(props.app);
  const way = () => props.draft.way;
  const email = () => {
    const current = way();
    return current?.kind === "email" ? current : undefined;
  };
  const kind = createField<string>(() => way()?.kind ?? "");
  const recipient = createField(() => email()?.recipient ?? "");
  const url = createField(() => {
    const current = way();
    return current?.kind === "portal" ? current.url : "";
  });
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = { kind: kind.value(), recipient: recipient.value(), url: url.value() };
    // The cover letter belongs to the email way and is gone after the change.
    if (email() && sent.kind !== "email" && !window.confirm(m.way_change_confirm())) return;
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
    if (!(await action.change("/weg", "PUT", { way: next }))) return;
    kind.settle(sent.kind);
    recipient.settle(sent.recipient);
    url.settle(sent.url);
  };
  return (
    <Section id="weg" title={m.way_title()}>
      <form onSubmit={submit}>
        <label>
          {m.way_label()}
          <select value={kind.value()} onChange={(event) => kind.set(event.currentTarget.value)}>
            <option value="">{m.choose()}</option>
            <option value="email">{m.way_email()}</option>
            <option value="portal">{m.way_portal()}</option>
            <option value="post">{m.way_post()}</option>
          </select>
        </label>
        <Show when={kind.value() === "email"}>
          <label>
            {m.recipient()}
            <input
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
          <label>
            {m.portal_url()}
            <input
              type="url"
              maxlength={2048}
              spellcheck={false}
              value={url.value()}
              onInput={(event) => url.set(event.currentTarget.value)}
            />
          </label>
        </Show>
        <button type="submit" aria-disabled={busyState(action)}>
          {m.way_save()}
        </button>
        <Messages action={action} />
      </form>
    </Section>
  );
};

export const CoverSection = (props: { app: App; draft: Draft }) => {
  const action = createChange(props.app);
  const email = () => {
    const current = props.draft.way;
    return current?.kind === "email" ? current : undefined;
  };
  const subject = createField(() => email()?.subject ?? "");
  const body = createField(() => email()?.body ?? "");
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = { subject: subject.value(), body: body.value() };
    if (!(await action.change("/anschreiben", "PUT", sent))) return;
    subject.settle(sent.subject);
    body.settle(sent.body);
  };
  return (
    <Section id="anschreiben" title={m.cover_title()}>
      <form onSubmit={submit}>
        <label>
          {m.subject()}
          <input
            type="text"
            maxlength={200}
            value={subject.value()}
            onInput={(event) => subject.set(event.currentTarget.value)}
          />
        </label>
        <label>
          {m.cover_body()}
          <textarea
            rows={8}
            maxlength={12000}
            value={body.value()}
            onInput={(event) => body.set(event.currentTarget.value)}
          />
        </label>
        <button type="submit" aria-disabled={busyState(action)}>
          {m.cover_save()}
        </button>
        <Messages action={action} />
      </form>
    </Section>
  );
};

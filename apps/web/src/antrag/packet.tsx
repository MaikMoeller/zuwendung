import { useRouter } from "@tanstack/solid-router";
import { createSignal, For, Show, untrack } from "solid-js";
import { berlinDay, dayTimestamp } from "../../../../packages/foerderung/src/fields.ts";
import { api } from "../api.ts";
import { focus } from "../forms.tsx";
import { dateLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { type App, applicationError, blocked, createAction } from "./action.ts";
import { Contents, PortalLink } from "./contents.tsx";
import { createField } from "./field.ts";
import { busyState, Messages, Section } from "./parts.tsx";
import type { Draft, Packet, Submission } from "./types.ts";

const CopyFields = (props: { texts: Packet["texts"] }) => {
  const [notice, setNotice] = createSignal("");
  const [error, setError] = createSignal("");
  const copy = async (heading: string, text: string) => {
    setError("");
    setNotice("");
    try {
      await navigator.clipboard.writeText(text);
      setNotice(m.field_copied({ name: heading }));
    } catch {
      setError(m.copy_error());
    }
  };
  return (
    <>
      <h3>{m.copy_fields()}</h3>
      <ul class="entries">
        <For each={props.texts} keyed={(text) => text.id}>
          {(text) => (
            <li>
              <div>
                <strong>{text().heading}</strong>
                <p class="hint">{m.characters({ count: text().characters })}</p>
              </div>
              <button type="button" onClick={() => void copy(text().heading, text().text)}>
                {m.copy_field({ name: text().heading })}
              </button>
            </li>
          )}
        </For>
      </ul>
      <p role="status">{notice()}</p>
      <Show when={error()}>
        <p class="error" role="alert">
          {error()}
        </p>
      </Show>
    </>
  );
};

const Submitted = (props: { submission: Submission }) => (
  <>
    <p>
      <strong>
        {m.submitted_on({
          date: dateLabel(berlinDay(props.submission.submittedAt ?? props.submission.startedAt)),
          name: props.submission.actorName,
        })}
      </strong>
    </p>
    <Show when={props.submission.reference}>
      <p class="record-text">
        {m.reference()}: {props.submission.reference}
      </p>
    </Show>
  </>
);

const SubmitForm = (props: { app: App; checksum: string; done: () => void }) => {
  const router = useRouter();
  const action = createAction();
  const today = untrack(() => berlinDay(Date.now()));
  const day = createField(() => today);
  const reference = createField(() => "");
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (blocked(props.app)) {
      action.setNotice("");
      return void action.setError(m.unsaved_block());
    }
    const submittedAt = dayTimestamp(day.value(), Date.now());
    void action.run(async () => {
      const result = await api(`${props.app.base}/einreichen`, "POST", {
        checksum: props.checksum,
        submittedAt,
        ...(reference.value().trim() && { reference: reference.value().trim() }),
      });
      if (!result.ok) {
        if (result.status === 409) await router.invalidate();
        action.setError(applicationError(result.error));
        return false;
      }
      await router.invalidate();
      props.done();
      return true;
    });
  };
  return (
    <form onSubmit={submit} aria-labelledby="submit-title">
      <h3 id="submit-title">{m.submit_title()}</h3>
      <label>
        {m.submitted_date()}
        <input
          type="date"
          required
          max={today}
          value={day.value()}
          onInput={(event) => day.set(event.currentTarget.value)}
        />
      </label>
      <label>
        {m.reference_optional()}
        <input
          type="text"
          maxlength={1000}
          value={reference.value()}
          onInput={(event) => reference.set(event.currentTarget.value)}
        />
      </label>
      <button class="primary" type="submit" aria-disabled={busyState(action)}>
        {m.submit_application()}
      </button>
      <Messages action={action} />
    </form>
  );
};

/** The approved or submitted version for a portal or the post. */
export const PacketSection = (props: { app: App; draft: Draft; packet: Packet }) => {
  const [notice, setNotice] = createSignal("");
  const submitted = () =>
    props.draft.submission?.status === "sent" ? props.draft.submission : undefined;
  const href = (path: string) =>
    `/api${props.app.base}/paket${path}?checksum=${encodeURIComponent(props.packet.checksum)}`;
  const done = () => {
    setNotice(m.submission_saved());
    focus("paket");
  };
  return (
    <Section id="paket" title={submitted() ? m.packet_submitted() : m.packet_title()}>
      <p role="status">{notice()}</p>
      <Show when={submitted()}>{(entry) => <Submitted submission={entry()} />}</Show>
      <Show when={props.packet.way?.kind === "portal" && props.packet.way}>
        {(way) => (
          <p class="record-text">
            <PortalLink url={way().url} />
          </p>
        )}
      </Show>
      <CopyFields texts={props.packet.texts} />
      <Contents
        view={props.packet}
        pdfHref={href("/pdf")}
        fileHref={(id) => href(`/dateien/${encodeURIComponent(id)}`)}
      />
      <Show when={!submitted() && props.draft.status === "entwurf"}>
        <SubmitForm app={props.app} checksum={props.packet.approval.checksum} done={done} />
      </Show>
    </Section>
  );
};

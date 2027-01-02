import {
  Button,
  controlClass,
  errorClass,
  formClass,
  hintClass,
  labelClass,
  typedTextClass,
} from "@zuwendung/ui";
import { type Component, createSignal, For, Show, untrack } from "solid-js";
import { berlinDay, dayTimestamp } from "../../../../packages/foerderung/src/fields.ts";
import { api } from "../api.ts";
import { dateLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { type App, blocked, blockedText, createAction, rejected } from "./action.ts";
import { PortalLink } from "./contents.tsx";
import { createField, sameTrimmed } from "./field.ts";
import { busyState, Messages, Section } from "./parts.tsx";
import type { Approval, ContentsProps, CopyText, Delivery, Submission } from "./types.ts";

const CopyFields = (props: { texts: CopyText[] }) => {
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
      <h3 class="font-semibold wrap-anywhere">{m.copy_fields()}</h3>
      <ul class="divide-y divide-border rounded-lg border border-border *:flex *:flex-wrap *:items-center *:justify-between *:gap-3 *:px-4 *:py-3 *:wrap-anywhere">
        <For each={props.texts} keyed={(text) => text.id}>
          {(text) => (
            <li>
              <div>
                <strong>{text().heading}</strong>
                <p class={hintClass}>{m.characters({ count: text().characters })}</p>
              </div>
              <Button onClick={() => void copy(text().heading, text().text)}>
                {m.copy_field({ name: text().heading })}
              </Button>
            </li>
          )}
        </For>
      </ul>
      <p role="status">{notice()}</p>
      <Show when={error()}>
        <p class={errorClass} role="alert">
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
      <p class={typedTextClass}>
        {m.reference()}: {props.submission.reference}
      </p>
    </Show>
  </>
);

const SubmitForm = (props: { app: App; checksum: string; done: () => void }) => {
  const action = createAction();
  const [today, setToday] = createSignal(berlinDay(Date.now()));
  // The suggested day stays, even if the page is open past midnight.
  const suggested = untrack(today);
  const day = props.app.inputs.trackAside(
    m.submitted_date(),
    createField(() => suggested),
  );
  const reference = props.app.inputs.trackAside(
    m.reference_optional(),
    createField(() => "", sameTrimmed),
  );
  // Any way to reach or use the date field, which may keep the focus past midnight.
  const refresh = () => setToday(berlinDay(Date.now()));
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (blocked(props.app)) {
      action.setNotice("");
      return void action.setError(blockedText(props.app));
    }
    const sent = { day: day.value(), reference: reference.value() };
    const submittedAt = dayTimestamp(sent.day, Date.now());
    const settle = () => {
      day.settle(sent.day);
      reference.settle(sent.reference);
    };
    void action.run(async () => {
      const result = await api(`${props.app.base}/einreichen`, "POST", {
        checksum: props.checksum,
        submittedAt,
        ...(sent.reference.trim() && { reference: sent.reference.trim() }),
      });
      if (!result.ok) {
        action.setError(await rejected(props.app, result));
        return false;
      }
      if (!(await props.app.reload(settle))) {
        action.setError(m.saved_not_loaded());
        return false;
      }
      props.done();
      return true;
    });
  };
  return (
    <form
      class={formClass}
      onSubmit={submit}
      onFocusIn={refresh}
      onPointerDown={refresh}
      onKeyDown={refresh}
      aria-labelledby="submit-title"
    >
      <h3 class="font-semibold wrap-anywhere" id="submit-title">
        {m.submit_title()}
      </h3>
      <label class={labelClass}>
        {m.submitted_date()}
        <input
          class={controlClass}
          type="date"
          required
          max={today()}
          value={day.value()}
          onInput={(event) => day.set(event.currentTarget.value)}
        />
      </label>
      <label class={labelClass}>
        {m.reference_optional()}
        <input
          class={controlClass}
          type="text"
          maxlength={1000}
          value={reference.value()}
          onInput={(event) => reference.set(event.currentTarget.value)}
        />
      </label>
      <Button variant="primary" type="submit" aria-disabled={busyState(action)}>
        {props.app.words.submit()}
      </Button>
      <Messages action={action} />
    </form>
  );
};

type Packet = {
  checksum: string;
  way: Delivery["way"];
  texts: CopyText[];
  approval: Approval;
};

/** The approved or submitted version for a portal or the post. */
export const PacketSection = <V extends Packet>(props: {
  app: App;
  submission: Submission | null;
  /** False once nothing can be submitted any more. */
  open: boolean;
  packet: V;
  Contents: Component<ContentsProps<V>>;
}) => {
  const [notice, setNotice] = createSignal("");
  const submitted = () => (props.submission?.status === "sent" ? props.submission : undefined);
  const href = (path: string) =>
    `/api${props.app.base}/paket${path}?checksum=${encodeURIComponent(props.packet.checksum)}`;
  const done = () => {
    setNotice(m.submission_saved());
    props.app.focus("paket");
  };
  return (
    <Section id="paket" title={submitted() ? m.packet_submitted() : m.packet_title()}>
      <p role="status">{notice()}</p>
      <Show when={submitted()}>{(entry) => <Submitted submission={entry()} />}</Show>
      <Show when={props.packet.way?.kind === "portal" && props.packet.way}>
        {(way) => (
          <p class={typedTextClass}>
            <PortalLink url={way().url} />
          </p>
        )}
      </Show>
      <CopyFields texts={props.packet.texts} />
      <props.Contents
        view={props.packet}
        pdfHref={href("/pdf")}
        fileHref={(id) => href(`/dateien/${encodeURIComponent(id)}`)}
      />
      <Show when={!submitted() && props.open}>
        <SubmitForm app={props.app} checksum={props.packet.approval.checksum} done={done} />
      </Show>
    </Section>
  );
};

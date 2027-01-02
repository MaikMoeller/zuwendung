import {
  actionsClass,
  Button,
  controlClass,
  factsClass,
  fieldGridClass,
  formClass,
  hintClass,
  labelClass,
  linkTargetClass,
  typedTextClass,
} from "@zuwendung/ui";
import { Upload } from "lucide";
import { Show } from "solid-js";
import { createField, createForm, sameTrimmed } from "../antrag/field.ts";
import { accept, createPick, pickedFile } from "../antrag/files.tsx";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages, Section, sizeLabel } from "../antrag/parts.tsx";
import { type Close, Editable, NewEntry, noticeOf } from "../fit/editing.tsx";
import { focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { giveUp } from "../frame/give-up.ts";
import { dateLabel, eurosLabel, germanEuros } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { noticeBody, sameAmount } from "./model.ts";
import type { Notice } from "./types.ts";
import { createWorkAction, type Work } from "./work.ts";

const day = (value: string | null) => (value ? dateLabel(value) : m.unknown());

const NoticeFacts = (props: { notice: Notice }) => (
  <dl class={factsClass}>
    <div>
      <dt>{m.notice_granted()}</dt>
      <dd>
        {props.notice.grantedCents === null ? m.unknown() : eurosLabel(props.notice.grantedCents)}
      </dd>
    </div>
    <div>
      <dt>{m.notice_date()}</dt>
      <dd>{day(props.notice.date)}</dd>
    </div>
    <div>
      <dt>{m.reference()}</dt>
      <dd class={typedTextClass}>{props.notice.reference ?? m.unknown()}</dd>
    </div>
    <div>
      <dt>{m.notice_from()}</dt>
      <dd>{day(props.notice.periodFrom)}</dd>
    </div>
    <div>
      <dt>{m.notice_to()}</dt>
      <dd>{day(props.notice.periodTo)}</dd>
    </div>
  </dl>
);

const createNoticeForm = (work: Work, notice: () => Notice) => {
  const stored = {
    granted: () => germanEuros(notice().grantedCents),
    date: () => notice().date ?? "",
    reference: () => notice().reference ?? "",
    periodFrom: () => notice().periodFrom ?? "",
    periodTo: () => notice().periodTo ?? "",
  };
  const labels = {
    granted: m.notice_granted_input,
    date: m.notice_date,
    reference: m.reference,
    periodFrom: m.notice_from,
    periodTo: m.notice_to,
  };
  const field = (key: keyof typeof stored, same?: (first: string, second: string) => boolean) =>
    work.inputs.track(`${m.notice_title()}: ${labels[key]()}`, createField(stored[key], same));
  const form = createForm({
    granted: field("granted", sameAmount),
    date: field("date"),
    reference: field("reference", sameTrimmed),
    periodFrom: field("periodFrom"),
    periodTo: field("periodTo"),
  });
  const states = () =>
    (Object.keys(stored) as (keyof typeof stored)[]).map((key) => ({
      label: labels[key](),
      field: form.fields[key],
      stored: stored[key],
    }));
  return { form, states };
};

const NoticeForm = (props: { work: Work; notice: Notice; close: Close }) => {
  const action = createWorkAction(props.work);
  const { form, states } = createNoticeForm(props.work, () => props.notice);
  const { granted, date, reference, periodFrom, periodTo } = form.fields;
  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = form.values();
    const result = noticeBody(sent);
    if ("error" in result) {
      action.setNotice("");
      return void action.setError(
        result.error === "amount" ? m.notice_amount_error() : m.notice_period_error(),
      );
    }
    const body = { ...result.body, version: props.notice.version };
    const settle = () => form.settle(sent);
    const saved = await action.send("/bescheid", "PUT", body, { conflict: form.conflict, settle });
    if (saved && !states().some(({ field }) => field.dirty())) props.close(noticeOf(action));
  };
  return (
    <form class={formClass} onSubmit={save} aria-label={m.notice_edit()}>
      <label class={labelClass}>
        {m.notice_granted_input()}
        <input
          class={controlClass}
          inputmode="decimal"
          maxlength={24}
          value={granted.value()}
          onInput={(event) => granted.set(event.currentTarget.value)}
        />
      </label>
      <label class={labelClass}>
        {m.notice_date()}
        <input
          class={controlClass}
          type="date"
          value={date.value()}
          onInput={(event) => date.set(event.currentTarget.value)}
        />
      </label>
      <label class={labelClass}>
        {m.reference()}
        <input
          class={controlClass}
          maxlength={200}
          value={reference.value()}
          onInput={(event) => reference.set(event.currentTarget.value)}
        />
      </label>
      <div class={fieldGridClass}>
        <label class={labelClass}>
          {m.notice_from()}
          <input
            class={controlClass}
            type="date"
            value={periodFrom.value()}
            onInput={(event) => periodFrom.set(event.currentTarget.value)}
          />
        </label>
        <label class={labelClass}>
          {m.notice_to()}
          <input
            class={controlClass}
            type="date"
            value={periodTo.value()}
            onInput={(event) => periodTo.set(event.currentTarget.value)}
          />
        </label>
      </div>
      <FormState focusId="bescheid" entries={states()} />
      <div class={actionsClass}>
        <Button type="submit" aria-disabled={busyState(action)}>
          {m.notice_save()}
        </Button>
        <Button
          onClick={async () => {
            if (!(await giveUp(form))) return;
            props.close();
          }}
        >
          {m.cancel()}
        </Button>
      </div>
      <Messages action={action} />
    </form>
  );
};

const UploadForm = (props: { work: Work; notice: Notice; close: Close }) => {
  const action = createWorkAction(props.work);
  const { pick, uploaded, dirty, discard } = createPick(props.work);
  const upload = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const file = pickedFile(form);
    if (!file) {
      action.setNotice("");
      return void action.setError(m.file_rejected());
    }
    const data = new FormData();
    data.set("file", file);
    data.set("version", String(props.notice.version));
    const settle = () => uploaded(form, file);
    const saved = await action.send("/bescheid/datei", "POST", data, { settle });
    // A file picked meanwhile is not uploaded yet and stays in view.
    if (saved && !dirty()) props.close(noticeOf(action));
  };
  return (
    <form class={formClass} onSubmit={upload}>
      <label class={labelClass}>
        {m.notice_file_choose()}
        <input
          class={controlClass}
          type="file"
          name="file"
          accept={accept}
          required
          aria-describedby="notice-file-hint"
          onChange={(event) => pick(event.currentTarget)}
        />
      </label>
      <p class={hintClass} id="notice-file-hint">
        {m.file_hint()}
      </p>
      <div class={actionsClass}>
        <Button type="submit" aria-disabled={busyState(action)}>
          {m.file_upload()}
        </Button>
        <Button
          onClick={async () => {
            if (await giveUp({ dirty, discard })) props.close();
          }}
        >
          {m.cancel()}
        </Button>
      </div>
      <Messages action={action} />
    </form>
  );
};

const NoticeFile = (props: { work: Work; notice: Notice }) => {
  const action = createWorkAction(props.work);
  const remove = async () => {
    const name = props.notice.file?.name ?? "";
    if (!(await ask(m.notice_file_remove_confirm({ name }), m.remove_action()))) return;
    const body = { version: props.notice.version };
    if (await action.send("/bescheid/datei", "DELETE", body)) focus("bescheid");
  };
  return (
    <>
      <h3 class="font-semibold wrap-anywhere">{m.notice_file()}</h3>
      <Show when={props.notice.file} fallback={<p>{m.unknown()}</p>}>
        {(file) => (
          <>
            <p class={typedTextClass}>
              <a class={linkTargetClass} href={`/api${props.work.base}/bescheid/datei`} download>
                {file().name}
              </a>{" "}
              ({sizeLabel(file().size)})
            </p>
            <div class={actionsClass}>
              <Button
                variant="ghost"
                aria-label={m.file_remove({ name: file().name })}
                aria-disabled={busyState(action)}
                onClick={() => void remove()}
              >
                {m.remove_action()}
              </Button>
            </div>
          </>
        )}
      </Show>
      <Messages action={action} />
      <NewEntry id="bescheid-datei" icon={Upload} label={m.notice_file_add()}>
        {(close) => <UploadForm {...props} close={close} />}
      </NewEntry>
    </>
  );
};

export const NoticeSection = (props: { work: Work; notice: Notice }) => (
  <Section id="bescheid" title={m.notice_title()}>
    <NoticeFacts notice={props.notice} />
    <Editable
      forms={[
        {
          label: m.notice_edit(),
          children: (close) => <NoticeForm {...props} close={close} />,
        },
      ]}
    />
    <NoticeFile work={props.work} notice={props.notice} />
  </Section>
);

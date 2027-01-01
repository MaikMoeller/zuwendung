import { Link } from "@tanstack/solid-router";
import {
  Button,
  buttonClass,
  cn,
  Dialog,
  Icon,
  type IconNode,
  List,
  rowClass,
} from "@zuwendung/ui";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Folder,
  Inbox,
  ReceiptEuro,
  StickyNote,
} from "lucide";
import type { Element } from "solid-js";
import { createEffect, createSignal, For, Match, Show, Switch } from "solid-js";
import { focus } from "../forms.tsx";
import { listRecords, type RecordSummary } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { captureOpen, closeCapture } from "./button.tsx";

type Target = "note" | "entry";
const targets = {
  note: { title: m.capture_note_case, hash: "record-notes" },
  entry: { title: m.capture_entry_case, hash: "fristen" },
};

/** The page may already be the right one. Then no navigation moves the focus to its part. */
const leaveTo = (id: string) => {
  closeCapture();
  focus(id);
};

const Text = (props: { icon: IconNode; title: string; hint: string }) => (
  <>
    <Icon icon={props.icon} class="text-muted-foreground" />
    <span class="min-w-0 grow">
      <span class="block font-semibold">{props.title}</span>
      <span class="block text-muted-foreground text-sm">{props.hint}</span>
    </span>
    <Icon icon={ChevronRight} class="text-muted-foreground" />
  </>
);

const Choices = (props: { choose: (target: Target) => void }) => {
  const row = cn(rowClass, "w-full text-left");
  const button = (id: string, target: Target, text: Element) => (
    <button type="button" id={id} class={row} onClick={() => props.choose(target)}>
      {text}
    </button>
  );
  return (
    <List>
      <li>
        <Link to="/zahlungen" hash="ausgaben" class={row} onClick={() => leaveTo("ausgaben")}>
          <Text icon={ReceiptEuro} title={m.capture_receipt()} hint={m.capture_receipt_hint()} />
        </Link>
      </li>
      <li>
        {button(
          "capture-note",
          "note",
          <Text icon={StickyNote} title={m.capture_note()} hint={m.capture_case_hint()} />,
        )}
      </li>
      <li>
        {button(
          "capture-entry",
          "entry",
          <Text icon={Calendar} title={m.capture_entry()} hint={m.capture_case_hint()} />,
        )}
      </li>
      <li>
        <Link to="/treffer/neu" class={row} onClick={closeCapture}>
          <Text icon={Inbox} title={m.lead_record()} hint={m.capture_lead_hint()} />
        </Link>
      </li>
      <li>
        <Link to="/akten/neu" class={row} onClick={closeCapture}>
          <Text icon={Folder} title={m.case_record()} hint={m.capture_new_case_hint()} />
        </Link>
      </li>
    </List>
  );
};

type Cases = { state: "loading" | "failed" } | { state: "ready"; rows: RecordSummary[] };

const CaseList = (props: { rows: RecordSummary[]; hash: string }) => (
  <Show
    when={props.rows.length}
    fallback={
      <>
        <p class="mb-3 text-muted-foreground text-sm">{m.cases_empty_text()}</p>
        <Link to="/akten/neu" class={buttonClass()} onClick={closeCapture}>
          {m.new_case()}
        </Link>
      </>
    }
  >
    <List>
      <For each={props.rows} keyed={(row) => row.id}>
        {(row) => (
          <li>
            <Link
              to="/akten/$id"
              params={{ id: row().id }}
              hash={props.hash}
              class={rowClass}
              onClick={() => leaveTo(props.hash)}
            >
              <span class="min-w-0 grow">
                <span class="block font-semibold">{row().name}</span>
                <span class="block text-muted-foreground text-sm">
                  {row().giver ?? m.giver_unknown()}
                </span>
              </span>
              <Icon icon={ChevronRight} class="text-muted-foreground" />
            </Link>
          </li>
        )}
      </For>
    </List>
  </Show>
);

const CaseStep = (props: { target: Target; back: () => void }) => {
  const [cases, setCases] = createSignal<Cases>({ state: "loading" });
  const load = async () => {
    setCases({ state: "loading" });
    try {
      setCases({ state: "ready", rows: (await listRecords("akten")).rows });
    } catch {
      setCases({ state: "failed" });
    }
  };
  createEffect(
    () => props.target,
    () => {
      void load();
    },
  );
  const rows = () => {
    const current = cases();
    return current.state === "ready" && current.rows;
  };
  return (
    <>
      <Button id="capture-back" variant="ghost" onClick={props.back}>
        <Icon icon={ChevronLeft} />
        {m.capture_back()}
      </Button>
      <div class="mt-2">
        <Switch>
          <Match when={cases().state === "loading"}>
            <p role="status" class="py-3 text-muted-foreground text-sm">
              {m.loading()}
            </p>
          </Match>
          <Match when={cases().state === "failed"}>
            <p role="alert" class="mb-3 text-danger">
              {m.load_failed_cases()}
            </p>
            <Button onClick={() => void load()}>{m.retry()}</Button>
          </Match>
          <Match when={rows()}>
            {(list) => <CaseList rows={list()} hash={targets[props.target].hash} />}
          </Match>
        </Switch>
      </div>
    </>
  );
};

/** What to add. A note or an entry belongs to a case, so those two ask for it first. */
export const CaptureDialog = () => {
  const [target, setTarget] = createSignal<Target | null>(null);
  const choose = (next: Target) => {
    setTarget(next);
    focus("capture-back");
  };
  const back = () => {
    const from = target();
    setTarget(null);
    if (from) focus(`capture-${from}`);
  };
  const close = () => {
    setTarget(null);
    closeCapture();
  };
  const title = () => {
    const current = target();
    return current ? targets[current].title() : m.capture();
  };
  return (
    <Dialog open={captureOpen()} title={title()} closeLabel={m.dialog_close()} onClose={close}>
      <Show when={captureOpen()}>
        <Show when={target()} fallback={<Choices choose={choose} />}>
          {(current) => <CaseStep target={current()} back={back} />}
        </Show>
      </Show>
    </Dialog>
  );
};

import { Link } from "@tanstack/solid-router";
import { Button, buttonClass, hintClass, NextStep, typedTextClass } from "@zuwendung/ui";
import { For, Show } from "solid-js";
import type { Work } from "../deadlines/work.ts";
import { statusLabel } from "../funding.ts";
import { type LeadStep, leadStep } from "../next-step.ts";
import { m } from "../paraglide/messages.js";
import { ReasonForm, type StatusChange, stepButtonId, stepId } from "../record/status.tsx";
import { daysText } from "../record/step-text.ts";
import { counted } from "./counts.ts";
import { FollowForm } from "./follow.tsx";
import type { ProgramData } from "./load.ts";

type Props = {
  work: Work;
  data: ProgramData;
  change: StatusChange;
  /** Saving would outdate the version the open form for the record was started with. */
  locked: boolean;
};
type Of<K extends LeadStep["kind"]> = Extract<LeadStep, { kind: K }>;

const titles: Record<LeadStep["kind"], () => string> = {
  entscheiden: m.step_decide,
  akte: m.step_case,
  ohne_akte: m.step_no_case,
  wiederherstellen: m.step_restore_lead,
};

const unclearText = ({ unclear }: Of<"entscheiden">) => {
  if (unclear === null) return m.step_unchecked();
  if (unclear === "je_idee") return m.step_unclear_ideas();
  return unclear ? counted(unclear, m.step_unclear_one, m.step_unclear) : m.step_unclear_none();
};

const Decide = (props: { step: Of<"entscheiden">; unconfirmed: boolean }) => (
  <>
    <Show when={props.step.excluded}>
      <p class="font-semibold">
        {counted(props.step.excluded, m.step_excluded_one, m.step_excluded)}
      </p>
    </Show>
    <p>{unclearText(props.step)}</p>
    <p>
      {daysText(props.step.deadline)} {props.unconfirmed ? m.step_day_unconfirmed() : ""}
    </p>
  </>
);

const StepText = (props: { step: LeadStep; data: ProgramData }) => {
  const of = <K extends LeadStep["kind"]>(kind: K) =>
    props.step.kind === kind ? (props.step as Of<K>) : undefined;
  return (
    <>
      <Show when={of("entscheiden")}>
        {(step) => <Decide step={step()} unconfirmed={props.data.fit.nextDeadlineUnconfirmed} />}
      </Show>
      <Show when={of("akte")}>
        {(step) => (
          <For each={step().akten} keyed={(entry) => entry.id}>
            {(entry) => (
              <p class="wrap-anywhere">
                {m.step_case_text({ name: entry().name, status: statusLabel[entry().status]() })}
              </p>
            )}
          </For>
        )}
      </Show>
      <Show when={of("ohne_akte")}>
        <p>{m.step_no_case_text()}</p>
      </Show>
      <Show when={props.data.row.rejectionReason}>
        {(reason) => (
          <p class={typedTextClass}>
            <strong>{m.reason()}</strong> {reason()}
          </p>
        )}
      </Show>
    </>
  );
};

const CaseLinks = (props: { step: Of<"akte"> }) => (
  <For each={props.step.akten} keyed={(entry) => entry.id}>
    {(entry) => (
      <Link
        class={buttonClass({ variant: props.step.akten.length === 1 ? "primary" : "outline" })}
        to="/akten/$id"
        params={{ id: entry().id }}
      >
        {props.step.akten.length === 1
          ? m.step_case_open()
          : m.step_case_open_name({ name: entry().name })}
      </Link>
    )}
  </For>
);

const StepButtons = (props: Props & { step: LeadStep }) => {
  const kind = () => props.step.kind;
  const waits = () => (props.locked || props.change.busy() ? "true" : "false");
  const act = (action: () => void) => () => {
    if (!props.locked) action();
  };
  return (
    <>
      <Show when={kind() === "entscheiden" || kind() === "ohne_akte"}>
        <Button
          id={stepButtonId("verfolgen")}
          variant="primary"
          aria-disabled={waits()}
          aria-describedby={props.locked ? "step-locked" : undefined}
          onClick={act(() => props.change.open("verfolgen"))}
        >
          {m.step_follow()}
        </Button>
      </Show>
      <Show when={kind() === "entscheiden"}>
        <Button
          id={stepButtonId("ablehnen")}
          aria-disabled={waits()}
          aria-describedby={props.locked ? "step-locked" : undefined}
          onClick={act(() => props.change.open("ablehnen"))}
        >
          {m.reject_action()}
        </Button>
      </Show>
      <Show when={props.step.kind === "akte" && props.step}>
        {(step) => <CaseLinks step={step() as Of<"akte">} />}
      </Show>
      <Show when={kind() === "wiederherstellen"}>
        <Button
          variant="primary"
          aria-disabled={waits()}
          onClick={() => void props.change.update("neu")}
        >
          {m.restore_lead()}
        </Button>
      </Show>
      <Show when={props.locked}>
        <p id="step-locked" class={hintClass}>
          {m.step_locked()}
        </p>
      </Show>
    </>
  );
};

/** Following or rejecting a programme, or the way to its case */
export const LeadNextStep = (props: Props) => {
  const step = () => leadStep({ ...props.data, row: props.data.row });
  const status = () => props.data.row.status;
  const form = () => {
    const open = props.change.form();
    if (open === "verfolgen") return status() === "abgelehnt" ? "" : open;
    return status() === "neu" ? open : "";
  };
  return (
    <NextStep
      id={stepId}
      label={m.next_step()}
      title={titles[step().kind]()}
      actions={
        <Show when={form()} fallback={<StepButtons {...props} step={step()} />}>
          <div id="step-form" class="w-full min-w-0">
            <Show
              when={form() === "verfolgen"}
              fallback={
                <ReasonForm
                  work={props.work}
                  change={props.change}
                  status="abgelehnt"
                  label={m.reject()}
                  hint={m.reject_hint()}
                />
              }
            >
              <FollowForm
                work={props.work}
                data={props.data}
                focusId={stepId}
                close={props.change.close}
              />
            </Show>
          </div>
        </Show>
      }
    >
      <StepText step={step()} data={props.data} />
    </NextStep>
  );
};

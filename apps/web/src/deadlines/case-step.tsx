import { Link } from "@tanstack/solid-router";
import { Button, buttonClass, hintClass, NextStep, typedTextClass } from "@zuwendung/ui";
import { Show } from "solid-js";
import { counted } from "../fit/counts.ts";
import { ask } from "../frame/ask.tsx";
import { dateLabel } from "../funding.ts";
import { type CaseStep, caseStep } from "../next-step.ts";
import { m } from "../paraglide/messages.js";
import { ReasonForm, type StatusChange, stepId } from "../record/status.tsx";
import { daysText } from "../record/step-text.ts";
import { isOverdue } from "./model.ts";
import type { CaseData } from "./types.ts";
import type { Work } from "./work.ts";

type Props = {
  work: Work;
  data: CaseData;
  change: StatusChange;
  /** Saving would outdate the version the open case form was started with. */
  locked: boolean;
};

const titleOf = (step: CaseStep) => {
  if (step.kind === "pflicht") return m.step_obligation({ name: step.obligation.title });
  const titles: Record<Exclude<CaseStep["kind"], "pflicht">, () => string> = {
    antrag: m.step_application,
    freigeben: m.step_approve,
    einreichen: m.step_send,
    versand: m.step_delivery,
    extern: m.step_external,
    bescheid: m.step_notice,
    abgleich: m.step_matching,
    pflichten: m.step_obligations,
    abschliessen: m.step_close,
    abgeschlossen: m.step_closed,
    abgelehnt: m.step_rejected,
    zurueckholen: m.step_discarded,
  };
  return titles[step.kind]();
};

const openText = (count: number) =>
  counted(count, m.step_obligations_open_one, m.step_obligations_open);

const dueText = (due: string | null, today: string) => {
  if (!due) return m.step_obligation_undated();
  const date = dateLabel(due);
  return isOverdue(due, today)
    ? m.step_obligation_overdue({ date })
    : m.step_obligation_due({ date });
};

/** One line each, from stored data only */
const textOf = (step: CaseStep, today: string): string[] => {
  switch (step.kind) {
    case "antrag": {
      const { openPoints } = step;
      const open =
        openPoints === null
          ? m.step_open_unknown()
          : counted(openPoints, m.step_open_one, m.step_open);
      return [open, daysText(step.deadline)];
    }
    case "freigeben":
      return [m.step_approve_text(), daysText(step.deadline)];
    case "einreichen":
      return [m.step_send_text(), daysText(step.deadline)];
    case "versand":
      return [m.step_delivery_text()];
    case "extern":
      return [daysText(step.deadline)];
    case "bescheid":
      return [m.step_notice_text()];
    case "abgleich":
      return [counted(step.count, m.step_matching_one, m.step_matching_text)];
    case "pflicht":
      return [dueText(step.obligation.due, today), ...(step.open > 1 ? [openText(step.open)] : [])];
    case "pflichten":
      return [m.step_obligations_text()];
    case "abschliessen":
      return [m.step_close_text()];
    case "abgeschlossen":
      return [step.open ? openText(step.open) : m.step_closed_text()];
    case "abgelehnt":
      return [m.step_rejected_text()];
    case "zurueckholen":
      return [m.step_discarded_text()];
  }
};

const applicationSteps = new Set<CaseStep["kind"]>([
  "antrag",
  "freigeben",
  "einreichen",
  "versand",
]);
/** Whether the card itself leads to the application */
export const leadsToApplication = (step: CaseStep) => applicationSteps.has(step.kind);

/** Where a step continues on this page */
const targetOf = (step: CaseStep) => {
  if (step.kind === "abgleich") return { hash: "abgleich", label: m.step_matching_go() };
  if (step.kind === "pflicht")
    return { hash: `pflicht-${step.obligation.id}`, label: m.step_obligation_go() };
  const list = step.kind === "pflichten" || (step.kind === "abgeschlossen" && step.open > 0);
  return list ? { hash: "pflichten", label: m.step_obligations_go() } : undefined;
};

/** Names what stays open, because a closed case cannot be opened again. */
export const closeCase = async (data: CaseData, change: StatusChange) => {
  const names = (data.granted?.obligations ?? [])
    .filter(({ fulfilledAt }) => fulfilledAt === null)
    .map(({ title }) => title)
    .join(", ");
  const question = names ? m.close_confirm_open({ names }) : m.close_confirm();
  if (await ask(question, m.close_external())) await change.update("abgeschlossen");
};

const StepButtons = (props: Props & { step: CaseStep }) => {
  const kind = () => props.step.kind;
  const waits = () => (props.locked || props.change.busy() ? "true" : "false");
  const described = () => (props.locked ? "step-locked" : undefined);
  const act = (action: () => unknown) => () => {
    if (!props.locked) void action();
  };
  const changes = () => ["bescheid", "abschliessen", "zurueckholen"].includes(kind());
  return (
    <>
      <Show when={leadsToApplication(props.step)}>
        <Link
          class={buttonClass({ variant: "primary" })}
          to="/akten/$id/antrag"
          params={{ id: props.data.row.id }}
        >
          {m.open_application()}
        </Link>
      </Show>
      <Show when={targetOf(props.step)}>
        {(target) => (
          <a class={buttonClass({ variant: "primary" })} href={`#${target().hash}`}>
            {target().label}
          </a>
        )}
      </Show>
      <Show when={kind() === "bescheid"}>
        <Button
          variant="primary"
          aria-disabled={waits()}
          aria-describedby={described()}
          onClick={act(() => props.change.update("bewilligt"))}
        >
          {m.approve_external()}
        </Button>
        <Button
          aria-disabled={waits()}
          aria-describedby={described()}
          onClick={act(() => props.change.update("abgelehnt"))}
        >
          {m.reject_external()}
        </Button>
      </Show>
      <Show when={kind() === "abschliessen"}>
        <Button
          variant="primary"
          aria-disabled={waits()}
          aria-describedby={described()}
          onClick={act(() => closeCase(props.data, props.change))}
        >
          {m.close_external()}
        </Button>
      </Show>
      <Show when={kind() === "zurueckholen"}>
        <Button
          variant="primary"
          aria-disabled={waits()}
          aria-describedby={described()}
          onClick={act(() => props.change.update("entwurf"))}
        >
          {m.restore_case()}
        </Button>
      </Show>
      <Show when={props.locked && changes()}>
        <p id="step-locked" class={hintClass}>
          {m.step_locked()}
        </p>
      </Show>
    </>
  );
};

/** What to do next with a case, and the form that discards a draft */
export const CaseNextStep = (props: Props) => {
  const step = () => caseStep(props.data);
  const discarding = () =>
    props.change.form() === "verwerfen" && props.data.row.status === "entwurf";
  const lines = () => textOf(step(), props.data.today);
  return (
    <NextStep
      id={stepId}
      label={m.next_step()}
      title={titleOf(step())}
      actions={
        <Show when={discarding()} fallback={<StepButtons {...props} step={step()} />}>
          <div id="step-form" class="w-full min-w-0">
            <ReasonForm
              work={props.work}
              change={props.change}
              status="verworfen"
              label={m.discard()}
              hint={m.discard_hint()}
            />
          </div>
        </Show>
      }
    >
      <p>{lines()[0]}</p>
      <Show when={lines()[1]}>
        <p>{lines()[1]}</p>
      </Show>
      <Show when={props.data.row.discardReason}>
        {(reason) => (
          <p class={typedTextClass}>
            <strong>{m.reason()}</strong> {reason()}
          </p>
        )}
      </Show>
    </NextStep>
  );
};

import { Link } from "@tanstack/solid-router";
import {
  actionsClass,
  Button,
  factsClass,
  formClass,
  linkTargetClass,
  typedTextClass,
} from "@zuwendung/ui";
import { For, Show, untrack } from "solid-js";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work, type WorkAction } from "../deadlines/work.ts";
import { type Close, Editable } from "../fit/editing.tsx";
import { Area, ExternalLink } from "../fit/fields.tsx";
import { createTracked } from "../fit/tracked.ts";
import { focus } from "../forms.tsx";
import { giveUp } from "../frame/give-up.ts";
import { dateLabel, statusLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { ChangeValues } from "./change-values.tsx";
import type { Change, ChangeCase, Experience } from "./types.ts";
import { acceptErrors, changeLabels, proposalErrors } from "./words.ts";

const heading = "search-changes";

const caseDeadline = ({ deadline, deadlineState }: ChangeCase) =>
  deadline ? dateLabel(deadline) : deadlineState === "laufend" ? m.ongoing() : m.unknown();

const CaseDeadlines = (props: { cases: ChangeCase[] }) => (
  <Show when={props.cases.length}>
    <p>{m.search_case_deadlines()}</p>
    <ul>
      <For each={props.cases} keyed={(row) => row.id}>
        {(row) => (
          <li>
            <Link class={linkTargetClass} to="/akten/$id" params={{ id: row().id }}>
              {row().name}
            </Link>{" "}
            {m.search_case_deadline({ date: caseDeadline(row()) })}
          </li>
        )}
      </For>
    </ul>
  </Show>
);

/** Tells proposals apart where only the name of a button is read out. */
const kindLabels = { verein: m.condition_club, projekt: m.condition_project };
const changeName = ({ group, conditionKind, old, new: next }: Change) => {
  const { text } = { ...old, ...next };
  const label = changeLabels[group]();
  if (typeof text !== "string") return label;
  return `${label}${conditionKind ? `, ${kindLabels[conditionKind]()}` : ""}: ${text}`;
};

type ReviewProps = { change: Change; work: Work; action: WorkAction };
const path = ({ id }: Change, choice: string) =>
  `/suche/aenderungen/${encodeURIComponent(id)}/${choice}`;

/** The reason is asked for only when someone rejects the proposal. */
const Reject = (props: ReviewProps & { close: Close }) => {
  const name = () => changeName(props.change);
  const form = createTracked(props.work, untrack(name), {
    reason: { label: m.search_optional_reason(), stored: () => "" },
  });
  const reject = async () => {
    const sent = form.values();
    const reason = sent.reason.trim();
    const body = { version: props.change.version, ...(reason && { reason }) };
    const options = { errors: proposalErrors, settle: () => form.settle(sent) };
    const url = path(props.change, "verwerfen");
    const done = await props.action.send(url, "POST", body, options, m.search_rejected());
    if (done || document.activeElement === document.body) focus(heading);
  };
  return (
    <form
      class={formClass}
      aria-label={`${m.search_discard()}: ${name()}`}
      onSubmit={(event) => {
        event.preventDefault();
        void reject();
      }}
    >
      <Area
        field={form.fields.reason}
        label={m.search_optional_reason()}
        hint={m.search_discard_hint()}
        maxlength={1000}
        rows={2}
      />
      <div class={actionsClass}>
        <Button
          type="submit"
          aria-label={`${m.search_discard()}: ${name()}`}
          aria-disabled={busyState(props.action)}
        >
          {m.search_discard()}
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
    </form>
  );
};

const Review = (props: ReviewProps) => {
  const name = () => changeName(props.change);
  const accept = async () => {
    if (props.change.outdated) return;
    const body = { version: props.change.version };
    const url = path(props.change, "annehmen");
    const options = { errors: acceptErrors };
    const done = await props.action.send(url, "POST", body, options, m.search_accepted());
    if (done || document.activeElement === document.body) focus(heading);
  };
  return (
    <Editable
      action={props.action}
      before={
        <Button
          aria-label={`${m.search_accept()}: ${name()}`}
          // A really disabled button would lose the focus when the proposal turns out to be outdated.
          aria-disabled={props.change.outdated ? "true" : busyState(props.action)}
          onClick={() => void accept()}
        >
          {m.search_accept()}
        </Button>
      }
      forms={[
        {
          label: m.search_discard(),
          name: `${m.search_discard()}: ${name()}`,
          children: (close) => <Reject {...props} close={close} />,
        },
      ]}
    />
  );
};

export const Changes = (props: { changes: Change[]; work?: Work }) => {
  const action = props.work && createWorkAction(props.work);
  return (
    <Section id={heading} title={m.search_changes()}>
      <Show when={props.changes.length} fallback={<p>{m.search_no_changes()}</p>}>
        <ul class="grid grid-cols-1">
          <For each={props.changes} keyed={(change) => change.id}>
            {(change) => (
              <li class="grid grid-cols-1 gap-3 border-border border-t py-3 wrap-anywhere">
                <h3 class="font-semibold wrap-anywhere">{changeLabels[change().group]()}</h3>
                <Show when={!action}>
                  <Link
                    class={linkTargetClass}
                    to="/treffer/$id"
                    params={{ id: change().trefferId }}
                  >
                    {change().trefferName}
                  </Link>
                </Show>
                <Show when={change().outdated}>
                  <p>
                    <strong>{m.search_outdated()}</strong>
                  </p>
                </Show>
                <div class={factsClass}>
                  <div>
                    <h4 class="font-semibold wrap-anywhere">{m.search_old()}</h4>
                    <ChangeValues values={change().old} />
                  </div>
                  <div>
                    <h4 class="font-semibold wrap-anywhere">{m.search_new()}</h4>
                    <ChangeValues values={change().new} />
                  </div>
                </div>
                <dl class={factsClass}>
                  <div>
                    <dt>{m.condition_source()}</dt>
                    <dd class={typedTextClass}>{change().passage}</dd>
                  </div>
                  <div>
                    <dt>{m.source()}</dt>
                    <dd>
                      <ExternalLink url={change().sourceUrl} />
                    </dd>
                  </div>
                  <div>
                    <dt>{m.giver_checked_on()}</dt>
                    <dd>{dateLabel(change().checkedAt)}</dd>
                  </div>
                </dl>
                <CaseDeadlines cases={change().cases} />
                {action && props.work && (
                  <Review change={change()} work={props.work} action={action} />
                )}
              </li>
            )}
          </For>
        </ul>
      </Show>
      {action && <Messages action={action} />}
    </Section>
  );
};

export const GiverExperience = (props: { experience: Experience }) => {
  const groups = () => [...new Set(props.experience.cases.map(({ status }) => status))];
  return (
    <Section id="search-experience" title={m.search_experience()}>
      <Show
        when={groups().length || props.experience.rejected.length}
        fallback={<p>{m.search_no_experience()}</p>}
      >
        <For each={groups()}>
          {(status) => (
            <>
              <h3 class="font-semibold wrap-anywhere">{statusLabel[status]()}</h3>
              <ul>
                <For
                  each={props.experience.cases.filter((row) => row.status === status)}
                  keyed={(row) => row.id}
                >
                  {(row) => (
                    <li class={typedTextClass}>
                      <Link class={linkTargetClass} to="/akten/$id" params={{ id: row().id }}>
                        {row().name}
                      </Link>
                    </li>
                  )}
                </For>
              </ul>
            </>
          )}
        </For>
        <Show when={props.experience.rejected.length}>
          <h3 class="font-semibold wrap-anywhere">{m.search_rejected_programs()}</h3>
          <ul>
            <For each={props.experience.rejected} keyed={(row) => row.id}>
              {(row) => (
                <li class={typedTextClass}>
                  <Link class={linkTargetClass} to="/treffer/$id" params={{ id: row().id }}>
                    {row().name}
                  </Link>
                  <p>{m.search_rejection_reason({ reason: row().reason || m.unknown() })}</p>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </Show>
    </Section>
  );
};

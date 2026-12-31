import { Link } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work, type WorkAction } from "../deadlines/work.ts";
import { ExternalLink } from "../fit/fields.tsx";
import { focus } from "../forms.tsx";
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
            <Link to="/akten/$id" params={{ id: row().id }}>
              {row().name}
            </Link>{" "}
            {m.search_case_deadline({ date: caseDeadline(row()) })}
          </li>
        )}
      </For>
    </ul>
  </Show>
);

const Review = (props: { change: Change; action: WorkAction }) => {
  const decide = async (choice: "annehmen" | "verwerfen", reason?: string) => {
    const done = await props.action.send(
      `/suche/aenderungen/${encodeURIComponent(props.change.id)}/${choice}`,
      "POST",
      { version: props.change.version, ...(reason && { reason }) },
      { errors: choice === "annehmen" ? acceptErrors : proposalErrors },
      choice === "annehmen" ? m.search_accepted() : m.search_rejected(),
    );
    if (done || document.activeElement === document.body) focus(heading);
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const reason = new FormData(event.currentTarget).get("reason")?.toString().trim();
        void decide("verwerfen", reason);
      }}
    >
      <div>
        <button
          type="button"
          class="primary"
          disabled={props.action.busy() || props.change.outdated}
          onClick={() => void decide("annehmen")}
        >
          {m.search_accept()}
        </button>
      </div>
      <label>
        {m.search_optional_reason()}
        <textarea name="reason" maxlength={1000} rows={2} />
      </label>
      <div>
        <button type="submit" disabled={props.action.busy()}>
          {m.search_discard()}
        </button>
      </div>
    </form>
  );
};

export const Changes = (props: { changes: Change[]; work?: Work }) => {
  const action = props.work && createWorkAction(props.work);
  return (
    <Section id={heading} title={m.search_changes()}>
      <Show when={props.changes.length} fallback={<p>{m.search_no_changes()}</p>}>
        <ul class="entry-list">
          <For each={props.changes} keyed={(change) => change.id}>
            {(change) => (
              <li class="entry">
                <h3>{changeLabels[change().group]()}</h3>
                <Show when={!action}>
                  <Link to="/treffer/$id" params={{ id: change().trefferId }}>
                    {change().trefferName}
                  </Link>
                </Show>
                <Show when={change().outdated}>
                  <p>
                    <strong>{m.search_outdated()}</strong>
                  </p>
                </Show>
                <div class="facts">
                  <div>
                    <h4>{m.search_old()}</h4>
                    <ChangeValues values={change().old} />
                  </div>
                  <div>
                    <h4>{m.search_new()}</h4>
                    <ChangeValues values={change().new} />
                  </div>
                </div>
                <dl class="facts">
                  <div>
                    <dt>{m.condition_source()}</dt>
                    <dd class="record-text">{change().passage}</dd>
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
                {action && <Review change={change()} action={action} />}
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
              <h3>{statusLabel[status]()}</h3>
              <ul>
                <For
                  each={props.experience.cases.filter((row) => row.status === status)}
                  keyed={(row) => row.id}
                >
                  {(row) => (
                    <li class="record-text">
                      <Link to="/akten/$id" params={{ id: row().id }}>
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
          <h3>{m.search_rejected_programs()}</h3>
          <ul>
            <For each={props.experience.rejected} keyed={(row) => row.id}>
              {(row) => (
                <li class="record-text">
                  <Link to="/treffer/$id" params={{ id: row().id }}>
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

import { typedTextClass } from "@zuwendung/ui";
import { For, Show } from "solid-js";
import { kindText } from "../fit/key-data.tsx";
import { deadlineKind } from "../fit/key-values.ts";
import { dateLabel, eurosLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";

const asDate = (value: unknown) => (typeof value === "string" ? dateLabel(value) : m.unknown());
const asEuros = (value: unknown) => (typeof value === "number" ? eurosLabel(value) : m.unknown());

type Values = Record<string, unknown>;

const fields: Record<string, [() => string, ((value: unknown, values: Values) => string)?]> = {
  deadlineState: [
    m.status,
    (value) => (value === "bekannt" ? m.known() : value === "laufend" ? m.ongoing() : m.unknown()),
  ],
  deadline: [m.deadline, asDate],
  deadlineRule: [
    m.deadline_kind,
    // The rule alone is empty for a fixed or an ongoing deadline.
    (_, values) => kindText(deadlineKind(values as Parameters<typeof deadlineKind>[0])),
  ],
  deadlineFrom: [m.key_window_from, asDate],
  deadlineFixed: [
    m.deadline_fixed,
    (value) => (value === true ? m.answer_yes() : value === false ? m.answer_no() : m.unknown()),
  ],
  amountState: [m.status, (value) => (value === "bekannt" ? m.known() : m.unknown())],
  amountFromCents: [m.search_amount_from, asEuros],
  amountToCents: [m.search_amount_to, asEuros],
  fundingType: [m.key_funding_type],
  fundingRate: [m.key_rate, (value) => (typeof value === "number" ? String(value) : m.unknown())],
  ownShare: [m.key_own_share],
  eligibleCosts: [m.key_eligible],
  earlyStart: [
    m.key_early_start,
    (value) => (value === "ja" ? m.answer_yes() : value === "nein" ? m.answer_no() : m.unknown()),
  ],
  reportingDuties: [m.key_reporting],
  kind: [
    m.condition_kind,
    (value) =>
      value === "verein"
        ? m.condition_club()
        : value === "projekt"
          ? m.condition_project()
          : m.unknown(),
  ],
  text: [m.condition_text],
  source: [m.condition_source],
};

export const ChangeValues = (props: { values: Values }) => {
  const keys = () => Object.keys(fields).filter((key) => Object.hasOwn(props.values, key));
  return (
    <Show when={keys().length} fallback={<p>{m.unknown()}</p>}>
      <dl>
        <For each={keys()}>
          {(key) => {
            const field = fields[key];
            if (!field) return null;
            const [label, format] = field;
            const value = () => props.values[key];
            return (
              <>
                <dt>{label()}</dt>
                <dd class={typedTextClass}>
                  {format
                    ? format(value(), props.values)
                    : String(value() ?? "").trim() || m.unknown()}
                </dd>
              </>
            );
          }}
        </For>
      </dl>
    </Show>
  );
};

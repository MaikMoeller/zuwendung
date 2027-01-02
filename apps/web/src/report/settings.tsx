import {
  controlClass,
  fieldGridClass,
  formClass,
  hintClass,
  labelClass,
  SaveButton,
  TextField,
  typedTextClass,
} from "@zuwendung/ui";
import { createSignal, For, flush, Show, untrack } from "solid-js";
import { type App, createChange } from "../antrag/action.ts";
import { createField, createForm, sameTrimmed } from "../antrag/field.ts";
import { FormState } from "../antrag/form-state.tsx";
import { Messages, Section } from "../antrag/parts.tsx";
import { focus } from "../forms.tsx";
import { dateLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { deviationName } from "./describe.ts";
import { FiguresList } from "./figures.tsx";
import type { Deviation, ReportData } from "./types.ts";

export const PeriodSection = (props: { app: App; report: ReportData }) => {
  const action = createChange(props.app);
  const stored = {
    from: () => props.report.period.from ?? "",
    to: () => props.report.period.to ?? "",
  };
  const { track } = props.app.inputs;
  const from = track(m.period_from(), createField(stored.from));
  const to = track(m.period_to(), createField(stored.to));
  const form = createForm({ from, to });
  const [wrong, setWrong] = createSignal(false);
  const label = (value: string) => (value ? dateLabel(value) : "");
  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = form.values();
    if (sent.from && sent.to && sent.from > sent.to) {
      action.setNotice("");
      action.setError("");
      setWrong(true);
      flush();
      return focus("period-to");
    }
    await action.change(
      "/zeitraum",
      "PUT",
      { from: sent.from || null, to: sent.to || null },
      { conflict: form.conflict, settle: () => form.settle(sent) },
    );
  };
  return (
    <Section id="zeitraum" title={m.report_period()}>
      <p class={hintClass}>{m.report_period_hint()}</p>
      <form class={formClass} onSubmit={save}>
        {/* Aligned at the top, because only one of the two can carry the error below it. */}
        <div class={`${fieldGridClass} *:self-start`}>
          <label class={labelClass}>
            {m.period_from()}
            <input
              class={controlClass}
              type="date"
              value={from.value()}
              onInput={(event) => {
                setWrong(false);
                from.set(event.currentTarget.value);
              }}
            />
          </label>
          <TextField
            id="period-to"
            label={m.period_to()}
            error={wrong() ? m.report_period_error() : undefined}
            type="date"
            value={to.value()}
            onInput={(event) => {
              setWrong(false);
              to.set(event.currentTarget.value);
            }}
          />
        </div>
        <FormState
          focusId="zeitraum"
          entries={[
            { label: m.period_from(), field: from, stored: () => label(stored.from()) },
            { label: m.period_to(), field: to, stored: () => label(stored.to()) },
          ]}
        />
        <SaveButton label={m.period_save()} busyLabel={m.saving()} busy={action.busy()} />
        <Messages action={action} />
      </form>
    </Section>
  );
};

const Explanation = (props: { app: App; report: ReportData; deviation: Deviation }) => {
  const action = createChange(props.app);
  const stored = () =>
    props.report.explanations.find((entry) => entry.key === props.deviation.key)?.text ?? "";
  const name = () => deviationName(props.deviation.key, props.report);
  const id = () => `deviation-${props.deviation.key}`;
  const field = props.app.inputs.track(untrack(name), createField(stored, sameTrimmed));
  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = field.value();
    await action.change(
      "/erklaerungen",
      "PUT",
      { key: props.deviation.key, text: sent.trim() },
      { conflict: field.conflict, settle: () => field.settle(sent) },
    );
  };
  return (
    <li class="grid grid-cols-1 gap-3 border-border border-t py-3 wrap-anywhere">
      <h3 id={id()} tabindex={-1} class={typedTextClass}>
        {name()}
      </h3>
      <form class={formClass} onSubmit={save} aria-labelledby={id()}>
        <label class={labelClass}>
          {m.explanation()}
          <textarea
            class={controlClass}
            rows={3}
            maxlength={2000}
            value={field.value()}
            onInput={(event) => field.set(event.currentTarget.value)}
          />
        </label>
        <FormState focusId={id()} entries={[{ label: m.explanation(), field, stored }]} />
        <SaveButton
          variant="outline"
          label={m.explanation_save()}
          busyLabel={m.saving()}
          busy={action.busy()}
        />
        <Messages action={action} />
      </form>
    </li>
  );
};

export const FiguresSection = (props: { app: App; report: ReportData }) => (
  <>
    <Section id="zahlen" title={m.report_figures()}>
      <p class={hintClass}>{m.report_figures_hint()}</p>
      <FiguresList figures={props.report.figures} />
    </Section>
    <Section id="erklaerungen" title={m.report_explanations()}>
      <Show when={props.report.deviations.length} fallback={<p>{m.deviations_none()}</p>}>
        <p class={hintClass}>{m.explanations_hint()}</p>
        <ul class="grid grid-cols-1">
          <For each={props.report.deviations} keyed={(deviation) => deviation.key}>
            {(deviation) => (
              <Explanation app={props.app} report={props.report} deviation={deviation()} />
            )}
          </For>
        </ul>
      </Show>
    </Section>
  </>
);

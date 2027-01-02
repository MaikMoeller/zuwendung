import { fieldGridClass, SelectField, TextAreaField, TextField } from "@zuwendung/ui";
import { createSignal, For, untrack } from "solid-js";
import { kinds } from "../../../packages/foerderung/src/fields.ts";
import { type Fields, germanEuros, kindLabel } from "./funding.ts";
import { m } from "./paraglide/messages.js";

export type AmountField = "amountFrom" | "amountTo";

export const FundingFields = (props: {
  record: Fields | undefined;
  amountId: (field: AmountField) => string;
  invalidAmount: AmountField | undefined;
  focusName: boolean;
  requireCore: boolean;
  requireSource: boolean;
}) => {
  const [deadlineState, setDeadline] = createSignal(
    untrack(() => props.record?.deadlineState ?? "unklar"),
  );
  return (
    <>
      <TextField
        label={m.field_name()}
        name="name"
        required
        maxlength={200}
        defaultValue={props.record?.name ?? ""}
        ref={(input) => {
          if (props.focusName)
            queueMicrotask(() => {
              if (input.isConnected) input.focus();
            });
        }}
      />
      <TextField
        label={m.giver()}
        name="giver"
        required={props.requireCore}
        maxlength={200}
        defaultValue={props.record?.giver ?? ""}
      />
      <SelectField
        label={m.kind()}
        name="kind"
        required={props.requireCore}
        value={props.record?.kind ?? ""}
      >
        <option value="">{m.choose()}</option>
        <For each={kinds}>{(kind) => <option value={kind}>{kindLabel[kind]()}</option>}</For>
      </SelectField>
      <div class={fieldGridClass}>
        <TextField
          label={m.source()}
          type="url"
          name="sourceUrl"
          required={props.requireSource}
          maxlength={2048}
          defaultValue={props.record?.sourceUrl ?? ""}
        />
        <TextField
          label={m.checked_at()}
          type="date"
          name="checkedAt"
          required={props.requireSource}
          defaultValue={props.record?.checkedAt ?? ""}
        />
      </div>
      <div class={fieldGridClass}>
        <SelectField
          label={m.deadline()}
          name="deadlineState"
          value={deadlineState()}
          onChange={(event) => setDeadline(event.currentTarget.value as Fields["deadlineState"])}
        >
          <option value="unklar">{m.unknown()}</option>
          <option value="bekannt">{m.known()}</option>
          <option value="laufend">{m.ongoing()}</option>
        </SelectField>
        <div hidden={deadlineState() !== "bekannt"}>
          <TextField
            label={m.deadline_date()}
            type="date"
            name="deadline"
            required={deadlineState() === "bekannt"}
            disabled={deadlineState() !== "bekannt"}
            defaultValue={props.record?.deadline ?? ""}
          />
        </div>
      </div>
      <AmountFields
        record={props.record}
        amountId={props.amountId}
        invalidAmount={props.invalidAmount}
      />
      <TextAreaField
        label={m.rationale()}
        name="rationale"
        required={props.requireCore && props.requireSource}
        rows={3}
        maxlength={1000}
        defaultValue={props.record?.rationale ?? ""}
      />
    </>
  );
};

const AmountFields = (props: {
  record: Fields | undefined;
  amountId: (field: AmountField) => string;
  invalidAmount: AmountField | undefined;
}) => {
  const [amountState, setAmount] = createSignal(
    untrack(() => props.record?.amountState ?? "unklar"),
  );
  return (
    <>
      <SelectField
        label={m.amount()}
        name="amountState"
        value={amountState()}
        onChange={(event) => setAmount(event.currentTarget.value as Fields["amountState"])}
      >
        <option value="unklar">{m.unknown()}</option>
        <option value="bekannt">{m.known()}</option>
      </SelectField>
      <div hidden={amountState() !== "bekannt"}>
        <div class={fieldGridClass}>
          <TextField
            label={m.amount_from()}
            name="amountFrom"
            id={props.amountId("amountFrom")}
            hint={m.amount_hint()}
            error={props.invalidAmount === "amountFrom" ? m.amount_error() : undefined}
            inputmode="decimal"
            maxlength={24}
            defaultValue={germanEuros(props.record?.amountFromCents)}
          />
          <TextField
            label={m.amount_to()}
            name="amountTo"
            id={props.amountId("amountTo")}
            error={props.invalidAmount === "amountTo" ? m.amount_error() : undefined}
            inputmode="decimal"
            maxlength={24}
            defaultValue={germanEuros(props.record?.amountToCents)}
          />
        </div>
      </div>
    </>
  );
};

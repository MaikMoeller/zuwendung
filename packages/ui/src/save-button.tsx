import { omit } from "solid-js";
import { Button, type ButtonProps } from "./button.tsx";
import { cn } from "./cn.ts";

/** Says that it is working. Both labels lie on top of each other, so the width stays the same. */
export const SaveButton = (
  props: Omit<ButtonProps, "children" | "icon" | "aria-label"> & {
    label: string;
    busyLabel: string;
    busy: boolean;
  },
) => {
  const rest = omit(props, "label", "busyLabel", "busy", "type", "variant");
  return (
    <Button
      {...rest}
      type={props.type ?? "submit"}
      variant={props.variant ?? "primary"}
      aria-disabled={props.busy ? "true" : "false"}
    >
      <span class="grid *:col-start-1 *:row-start-1">
        <span class={cn(props.busy && "invisible")}>{props.label}</span>
        <span class={cn(!props.busy && "invisible")}>{props.busyLabel}</span>
      </span>
    </Button>
  );
};

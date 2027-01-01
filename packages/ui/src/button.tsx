import type { JSX } from "@solidjs/web";
import { omit } from "solid-js";
import { cn } from "./cn.ts";

const looks = {
  primary: "border border-primary bg-primary text-primary-foreground hover:opacity-90",
  outline: "border border-control-border bg-background text-foreground hover:bg-accent-surface",
  ghost: "text-link hover:bg-accent-surface",
} as const;

type Look = { variant?: keyof typeof looks; icon?: boolean };

/** The classes of a button, also for links that lead to an action */
export const buttonClass = ({ variant = "outline", icon = false }: Look = {}) =>
  cn(
    "inline-flex min-h-tap max-w-full shrink-0 items-center justify-center gap-2 rounded-md text-center font-medium text-sm wrap-anywhere aria-disabled:cursor-wait aria-disabled:opacity-60 disabled:cursor-wait disabled:opacity-60",
    icon ? "min-w-tap" : "px-3.5",
    looks[variant],
  );

type Base = Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "class"> & {
  variant?: keyof typeof looks;
};
/** A button that shows only an icon needs a name. */
export type ButtonProps = (Base & { icon?: false }) | (Base & { icon: true; "aria-label": string });

export const Button = (props: ButtonProps) => {
  const rest = omit(props, "variant", "icon", "type");
  return (
    <button
      type={props.type ?? "button"}
      class={buttonClass({ variant: props.variant ?? "outline", icon: props.icon ?? false })}
      {...rest}
    />
  );
};

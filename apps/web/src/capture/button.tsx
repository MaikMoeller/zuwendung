import { Button, Icon } from "@zuwendung/ui";
import { Plus } from "lucide";
import { createSignal } from "solid-js";
import { m } from "../paraglide/messages.js";

const [open, setOpen] = createSignal(false);
/** One dialog in the frame serves all buttons. */
export const captureOpen = open;
export const closeCapture = () => setOpen(false);

export const CaptureButton = (props: { variant: "ghost" | "outline" }) => (
  <Button variant={props.variant} aria-haspopup="dialog" onClick={() => setOpen(true)}>
    <Icon icon={Plus} />
    {m.capture()}
  </Button>
);

import {
  actionsClass,
  Button,
  controlClass,
  formClass,
  hintClass,
  labelClass,
} from "@zuwendung/ui";
import { createSignal } from "solid-js";
import { ErrorMessage } from "../forms.tsx";
import { m } from "../paraglide/messages.js";

export const NewToken = (props: { token: string; onClose: () => void }) => {
  const [copied, setCopied] = createSignal(false);
  const [error, setError] = createSignal("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(props.token);
      setError("");
      setCopied(true);
    } catch {
      const input = document.getElementById("new-mcp-token");
      if (input instanceof HTMLInputElement) input.focus();
      setError(m.access_copy_error());
    }
  };

  return (
    <div class={formClass}>
      <p class={hintClass} id="token-once" role="status">
        {m.access_once()}
      </p>
      <label class={labelClass}>
        {m.access_token()}
        <input
          class={controlClass}
          id="new-mcp-token"
          type="text"
          readonly
          spellcheck={false}
          aria-describedby="token-once"
          value={props.token}
          ref={(input) =>
            queueMicrotask(() => {
              if (input.isConnected) input.focus();
            })
          }
          onFocus={(event) => event.currentTarget.select()}
        />
      </label>
      <div class={actionsClass}>
        <Button onClick={() => void copy()}>{m.access_copy()}</Button>
        <Button onClick={props.onClose}>{m.access_hide()}</Button>
      </div>
      <p role="status">{copied() ? m.access_copied() : ""}</p>
      <ErrorMessage text={error()} />
    </div>
  );
};

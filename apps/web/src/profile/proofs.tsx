import { Link } from "@tanstack/solid-router";
import { Badge, Button, hintClass, linkTargetClass, typedTextClass } from "@zuwendung/ui";
import { Check } from "lucide";
import { For, Show } from "solid-js";
import { busyState, Messages, Section, validLabel } from "../antrag/parts.tsx";
import type { FileInfo } from "../antrag/types.ts";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { ask } from "../frame/ask.tsx";
import { m } from "../paraglide/messages.js";
import type { Profile } from "./types.ts";

export const Proofs = (props: { work: Work; profile: Profile; files: FileInfo[] }) => {
  const action = createWorkAction(props.work);
  const marked = (id: string) => props.profile.proofs.some((proof) => proof.id === id);
  const toggle = async (file: FileInfo) => {
    const remove = marked(file.id);
    if (
      remove &&
      !(await ask(m.proof_unmark_confirm({ name: file.name }), m.proof_unmark_action()))
    )
      return;
    await action.send(
      `/profil/nachweise/${encodeURIComponent(file.id)}`,
      remove ? "DELETE" : "PUT",
      {},
    );
  };
  return (
    <Section id="nachweise" title={m.proofs_title()}>
      <p class={hintClass}>{m.proofs_hint()}</p>
      <Show
        when={props.files.length}
        fallback={
          <p>
            <Link class={linkTargetClass} to="/vereinsunterlagen">
              {m.proofs_empty()}
            </Link>
          </p>
        }
      >
        <ul class="divide-y divide-border rounded-lg border border-border *:flex *:flex-wrap *:items-center *:justify-between *:gap-3 *:px-4 *:py-3 *:wrap-anywhere">
          <For each={props.files} keyed={(file) => file.id}>
            {(file) => (
              <li>
                <div>
                  <span class={typedTextClass}>{file().name}</span>
                  <p class={hintClass}>{validLabel(file().validUntil)}</p>
                  <Show when={marked(file().id)}>
                    <Badge tone="success" icon={Check}>
                      {m.proof_marked()}
                    </Badge>
                  </Show>
                </div>
                <Button aria-disabled={busyState(action)} onClick={() => void toggle(file())}>
                  {marked(file().id)
                    ? m.proof_unmark({ name: file().name })
                    : m.proof_mark({ name: file().name })}
                </Button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Messages action={action} />
    </Section>
  );
};

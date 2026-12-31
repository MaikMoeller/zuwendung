import { Link } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { busyState, Messages, Section, validLabel } from "../antrag/parts.tsx";
import type { FileInfo } from "../antrag/types.ts";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { m } from "../paraglide/messages.js";
import type { Profile } from "./types.ts";

export const Proofs = (props: { work: Work; profile: Profile; files: FileInfo[] }) => {
  const action = createWorkAction(props.work);
  const marked = (id: string) => props.profile.proofs.some((proof) => proof.id === id);
  const toggle = (file: FileInfo) =>
    void action.send(
      `/profil/nachweise/${encodeURIComponent(file.id)}`,
      marked(file.id) ? "DELETE" : "PUT",
      {},
    );
  return (
    <Section id="nachweise" title={m.proofs_title()}>
      <p class="hint">{m.proofs_hint()}</p>
      <Show
        when={props.files.length}
        fallback={
          <p>
            <Link to="/vereinsunterlagen">{m.proofs_empty()}</Link>
          </p>
        }
      >
        <ul class="entries">
          <For each={props.files} keyed={(file) => file.id}>
            {(file) => (
              <li>
                <div>
                  <span class="record-text">{file().name}</span>
                  <p class="hint">{validLabel(file().validUntil)}</p>
                  <Show when={marked(file().id)}>
                    <p>
                      <strong>{m.proof_marked()}</strong>
                    </p>
                  </Show>
                </div>
                <button
                  type="button"
                  aria-disabled={busyState(action)}
                  onClick={() => toggle(file())}
                >
                  {marked(file().id)
                    ? m.proof_unmark({ name: file().name })
                    : m.proof_mark({ name: file().name })}
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Messages action={action} />
    </Section>
  );
};

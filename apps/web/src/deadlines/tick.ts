import { useRouter } from "@tanstack/solid-router";
import { createAction } from "../antrag/action.ts";
import { api } from "../api.ts";
import { focus } from "../forms.tsx";
import { m } from "../paraglide/messages.js";
import type { Tick } from "./model.ts";
import type { Row } from "./types.ts";

/** Completes entries outside of their case, with the same call as there. */
export const createTicks = (heading: string) => {
  const router = useRouter();
  const action = createAction();
  const complete = async (row: Row, { version }: Tick) => {
    const done = await action.run(async () => {
      const base = `/akten/${encodeURIComponent(row.akteId)}/fristen`;
      const body = { version, done: true };
      const result = await api(`${base}/${encodeURIComponent(row.id)}/erledigt`, "POST", body);
      if (!result.ok) {
        const changed = result.status === 404 || result.status === 409;
        if (changed) await router.invalidate();
        if (changed) action.setError(m.todo_moved());
        else action.setError(result.status === 401 ? m.session_expired() : m.error_generic());
        return false;
      }
      await router.invalidate();
      action.setNotice(m.todo_done({ name: row.title ?? "" }));
      return true;
    });
    // The row is gone together with its button.
    if (done) focus(heading);
  };
  return { ...action, complete };
};
export type Ticks = ReturnType<typeof createTicks>;

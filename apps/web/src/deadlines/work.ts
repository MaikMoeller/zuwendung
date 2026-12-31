import { createAction, uploadError } from "../antrag/action.ts";
import type { Inputs } from "../antrag/field.ts";
import { api } from "../api.ts";
import { m } from "../paraglide/messages.js";

/** What the sections of a case share. */
export type Work = {
  akteId: string;
  /** Path below /api */
  base: string;
  inputs: Inputs;
  /** Shows the current state and then settles saved input. False if it could not be loaded. */
  reload: (settle?: () => void) => Promise<boolean>;
  /** True while the page may show an old state, because loading failed. */
  outdated: () => boolean;
};

const errors: Record<string, () => string> = {
  stale_version: m.work_stale,
  locked: m.work_locked,
  not_found: m.work_gone,
  invalid_input: m.invalid_application,
  unauthorized: m.session_expired,
};

type Form = {
  conflict?: () => boolean;
  settle?: () => void;
  /** A lost answer leaves open whether something new was stored. */
  creating?: boolean;
};

/** One request at a time. Input stays where it is unless the request succeeds. */
export const createWorkAction = (work: Work) => {
  const action = createAction();
  /** Shows what is stored, so the person can look before sending again. */
  const unclear = async () =>
    (await work.reload())
      ? m.entry_create_unclear()
      : `${m.entry_create_unclear()} ${m.outdated_block()}`;
  const explain = async (error: string, status: number, upload: boolean) => {
    // Someone else changed or removed something, so show what is stored now.
    if ((status === 409 || status === 404) && !(await work.reload())) return m.outdated_block();
    if (upload && (error === "invalid_input" || error === "too_large")) return uploadError(error);
    return (errors[error] ?? m.error_generic)();
  };
  const send = (path: string, method: string, body: object, form?: Form, done = m.saved()) =>
    action.run(async () => {
      if (work.outdated()) {
        action.setError(m.outdated_block());
        return false;
      }
      if (form?.conflict?.()) {
        action.setError(m.conflict_error());
        return false;
      }
      const result = await api(`${work.base}${path}`, method, body);
      if (!result.ok) {
        const lost = form?.creating && (result.status === 0 || result.status >= 500);
        action.setError(
          lost
            ? await unclear()
            : await explain(result.error, result.status, body instanceof FormData),
        );
        return false;
      }
      if (!(await work.reload(form?.settle))) {
        action.setError(m.saved_not_loaded());
        return false;
      }
      action.setNotice(done);
      return true;
    });
  return { ...action, send };
};
export type WorkAction = ReturnType<typeof createWorkAction>;

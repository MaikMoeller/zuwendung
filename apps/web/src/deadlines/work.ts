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
  exceeds_payment: m.exceeds_payment_error,
  position_in_use: m.position_in_use_error,
  payment_missing: m.payment_missing_error,
  expense_required: m.expense_required_error,
  invalid_input: m.invalid_application,
  unauthorized: m.session_expired,
};

type Form = {
  conflict?: () => boolean;
  settle?: () => void;
  /** A lost answer leaves open whether something new was stored. */
  creating?: boolean;
  /** Explains rejections that mean something special here. */
  errors?: Record<string, (answer: object) => string>;
};

/** One request at a time. Input stays where it is unless the request succeeds. */
export const createWorkAction = (work: Work) => {
  const action = createAction();
  /** Shows what is stored, so the person can look before sending again. */
  const unclear = async () =>
    (await work.reload())
      ? m.entry_create_unclear()
      : `${m.entry_create_unclear()} ${m.outdated_block()}`;
  const explain = async (
    { error, status, details }: { error: string; status: number; details?: object },
    upload: boolean,
    form?: Form,
  ) => {
    // Someone else changed or removed something, so show what is stored now.
    if ((status === 409 || status === 404) && !(await work.reload())) return m.outdated_block();
    const special = form?.errors?.[error];
    if (special) return special(details ?? {});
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
      const result = await api<{ approvalRevoked?: boolean } | undefined, object>(
        `${work.base}${path}`,
        method,
        body,
      );
      if (!result.ok) {
        const lost = form?.creating && (result.status === 0 || result.status >= 500);
        action.setError(
          lost ? await unclear() : await explain(result, body instanceof FormData, form),
        );
        return false;
      }
      if (!(await work.reload(form?.settle))) {
        action.setError(m.saved_not_loaded());
        return false;
      }
      action.setNotice(
        result.data?.approvalRevoked ? `${done} ${m.report_approval_revoked()}` : done,
      );
      return true;
    });
  return { ...action, send };
};
export type WorkAction = ReturnType<typeof createWorkAction>;

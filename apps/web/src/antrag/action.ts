import { createSignal } from "solid-js";
import { api } from "../api.ts";
import { m } from "../paraglide/messages.js";
import type { Inputs } from "./field.ts";
import type { Words } from "./words.ts";

const errors: Record<string, () => string> = {
  stale_version: m.application_stale,
  stale_preview: m.preview_stale,
  locked: m.locked_error,
  open_points: m.open_points_error,
  approval_required: m.approval_required_error,
  mail_disabled: m.mail_disabled,
  invalid_input: m.invalid_application,
  attachments_too_large: m.attachments_too_large,
  too_large: m.file_rejected,
  unauthorized: m.session_expired,
  not_found: m.application_gone,
};
export const applicationError = (error: string) => (errors[error] ?? m.error_generic)();
/** For uploads the only input the server can reject is the file itself. */
export const uploadError = (error: string) =>
  error === "invalid_input" ? m.file_rejected() : applicationError(error);

/** One request at a time per form, with its own messages. */
export const createAction = () => {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [notice, setNotice] = createSignal("");
  // Signal writes are batched, so the guard needs its own flag.
  const state = { running: false };
  const run = async (operation: () => Promise<boolean>) => {
    if (state.running) return false;
    state.running = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      return await operation();
    } catch {
      setError(m.error_generic());
      return false;
    } finally {
      state.running = false;
      setBusy(false);
    }
  };
  return { busy, error, notice, run, setError, setNotice };
};
export type Action = ReturnType<typeof createAction>;

export type App = {
  akteId: string;
  words: Words;
  /** Path below /api */
  base: string;
  version: () => number;
  revoked: () => void;
  inputs: Inputs;
  /** Shows the current state and then settles saved input. False if it could not be loaded. */
  reload: (settle?: () => void) => Promise<boolean>;
  /** Moves the focus after a request, unless it is on input that just lost its field. */
  focus: (id: string) => void;
  /** True while the page may show an old state, because loading failed. */
  outdated: () => boolean;
  /** True while a change to the draft is on its way. */
  changing: () => boolean;
  setChanging: (step: 1 | -1) => void;
};

/** Approving or sending now would leave out what is typed, on its way or stored by others. */
export const blocked = (app: App) => app.outdated() || app.changing() || app.inputs.blocking();
export const blockedText = (app: App) => (app.outdated() ? m.outdated_block() : m.unsaved_block());

/** Shows the current state after a rejected request and explains the rejection. */
export const rejected = async (
  app: App,
  result: { error: string; status: number },
  message = applicationError,
) => {
  if (result.status === 409 && !(await app.reload())) return m.outdated_block();
  return result.error === "stale_version" ? app.words.stale() : message(result.error);
};

/** A change to the draft: sends the version, reloads and reports a lost approval. */
export const createChange = (app: App) => {
  const action = createAction();
  const send = async (
    path: string,
    method: string,
    body: Record<string, unknown> | FormData,
    settle?: () => void,
  ) => {
    const version = app.version();
    if (body instanceof FormData) body.set("version", String(version));
    const result = await api<{ approvalRevoked: boolean }>(
      `${app.base}${path}`,
      method,
      body instanceof FormData ? body : { ...body, version },
    );
    // Reload first: edited fields keep their values, everything else shows the current state.
    if (!result.ok) {
      const message = body instanceof FormData ? uploadError : applicationError;
      action.setError(await rejected(app, result, message));
      return false;
    }
    if (result.data.approvalRevoked) app.revoked();
    if (!(await app.reload(settle))) {
      action.setError(m.saved_not_loaded());
      return false;
    }
    action.setNotice(
      result.data.approvalRevoked ? `${m.saved()} ${app.words.revoked()}` : m.saved(),
    );
    return true;
  };
  const change = (
    path: string,
    method: string,
    body: Record<string, unknown> | FormData = {},
    form?: { conflict?: () => boolean; settle?: () => void },
  ) =>
    action.run(async () => {
      if (app.outdated()) {
        action.setError(m.outdated_block());
        return false;
      }
      if (form?.conflict?.()) {
        action.setError(m.conflict_error());
        return false;
      }
      app.setChanging(1);
      try {
        return await send(path, method, body, form?.settle);
      } finally {
        app.setChanging(-1);
      }
    });
  return { ...action, change };
};
export type Change = ReturnType<typeof createChange>;

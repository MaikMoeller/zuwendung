import { useRouter } from "@tanstack/solid-router";
import { createSignal } from "solid-js";
import { api } from "../api.ts";
import { m } from "../paraglide/messages.js";
import type { Inputs } from "./field.ts";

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
  /** Path below /api */
  base: string;
  version: () => number;
  revoked: () => void;
  inputs: Inputs;
  /** True while a change to the draft is on its way. */
  changing: () => boolean;
  setChanging: (step: 1 | -1) => void;
};

/** Approving or sending now would leave out what is typed or on its way. */
export const blocked = (app: App) => app.changing() || app.inputs.unsaved();

/** A change to the draft: sends the version, reloads and reports a lost approval. */
export const createChange = (app: App) => {
  const router = useRouter();
  const action = createAction();
  const send = async (path: string, method: string, body: Record<string, unknown> | FormData) => {
    const version = app.version();
    if (body instanceof FormData) body.set("version", String(version));
    const result = await api<{ approvalRevoked: boolean }>(
      `${app.base}${path}`,
      method,
      body instanceof FormData ? body : { ...body, version },
    );
    // Reload first: edited fields keep their values, everything else shows the current state.
    if (!result.ok) {
      if (result.status === 409) await router.invalidate();
      const message = body instanceof FormData ? uploadError : applicationError;
      action.setError(message(result.error));
      return false;
    }
    await router.invalidate();
    if (result.data.approvalRevoked) app.revoked();
    action.setNotice(
      result.data.approvalRevoked ? `${m.saved()} ${m.approval_revoked_notice()}` : m.saved(),
    );
    return true;
  };
  const change = (
    path: string,
    method: string,
    body: Record<string, unknown> | FormData = {},
    form?: { conflict: () => boolean },
  ) =>
    action.run(async () => {
      if (form?.conflict()) {
        action.setError(m.conflict_error());
        return false;
      }
      app.setChanging(1);
      try {
        return await send(path, method, body);
      } finally {
        app.setChanging(-1);
      }
    });
  return { ...action, change };
};

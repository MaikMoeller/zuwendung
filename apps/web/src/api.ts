import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "better-auth/client";

/** `logo` is the version of the club's logo, it changes with the content. */
export type Session = { id: string; club: string; logo: string | null };
export type Member = { id: string; name: string; email: string };
export type AccessKey = { id: string; name?: string | null };

export const auth: {
  signIn: {
    email(input: { email: string; password: string }): Promise<{ error: unknown }>;
    passkey(): Promise<{ error: unknown }>;
  };
  signOut(): Promise<{ error: unknown }>;
  passkey: {
    addPasskey(input: { name: string }): Promise<{ error: unknown }>;
    deletePasskey(input: { id: string }): Promise<{ error: unknown }>;
  };
} = createAuthClient({ plugins: [passkeyClient()] });

type Result<T, ErrorDetails> =
  | { ok: true; data: T }
  | { ok: false; error: string; status: number; details?: ErrorDetails };

export const api = async <T, ErrorDetails = unknown>(
  path: string,
  method = "GET",
  body?: object,
): Promise<Result<T, ErrorDetails>> => {
  try {
    const response = await fetch(`/api${path}`, {
      method,
      ...(body instanceof FormData
        ? { body }
        : body && { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
    });
    // The body limit answers with plain text.
    if (response.status === 413) return { ok: false, error: "too_large", status: 413 };
    if (response.status === 204) return { ok: true, data: undefined as T };
    const result = await response.json();
    return response.ok
      ? { ok: true, data: result as T }
      : { ok: false, error: result.error, status: response.status, details: result };
  } catch {
    return { ok: false, error: "network", status: 0 };
  }
};

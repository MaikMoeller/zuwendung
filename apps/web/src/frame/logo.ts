import { createSignal } from "solid-js";

const [version, setVersion] = createSignal<string | null>(null);

/** Called with every loaded session, so the frame follows a new or removed logo. */
export const showLogo = (next: string | null) => {
  setVersion(next);
};

export const logoVersion = version;

/** The version in the address lets the browser keep the picture until it changes. */
export const logoAddress = () => {
  const current = version();
  return current && `/api/profil/logo?v=${encodeURIComponent(current)}`;
};

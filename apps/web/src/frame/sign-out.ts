import { createSignal } from "solid-js";
import { auth } from "../api.ts";

const [failed, setFailed] = createSignal(false);
export const signOutFailed = failed;

export const signOut = async () => {
  setFailed(false);
  try {
    const result = await auth.signOut();
    if (!result.error) {
      location.assign("/anmelden");
      return;
    }
  } catch {
    /* The same message covers a network failure. */
  }
  setFailed(true);
};

import { For } from "solid-js";
import { LeftInputs, OutdatedNotice } from "../antrag/form-state.tsx";
import type { FileInfo } from "../antrag/types.ts";
import { get } from "../fit/load.ts";
import { createPage } from "../fit/page.ts";
import { HistoryEntries } from "../history.tsx";
import { m } from "../paraglide/messages.js";
import { FieldEntry } from "./field-entry.tsx";
import { PendingPurposes } from "./pending.tsx";
import { Proofs } from "./proofs.tsx";
import type { Profile } from "./types.ts";

export const loadProfile = async () => {
  const [profile, library] = await Promise.all([
    get<Profile>("/profil"),
    get<{ files: FileInfo[] }>("/vereinsunterlagen"),
  ]);
  return { profile, files: library.files };
};

export const ProfilePage = (props: { loaded: Awaited<ReturnType<typeof loadProfile>> }) => {
  const { work, data } = createPage(() => props.loaded, loadProfile);
  return (
    <>
      <h1
        class="text-balance font-semibold font-title text-[1.75rem]/[2.125rem] wrap-anywhere md:text-2xl"
        id="profile-heading"
        tabindex={-1}
      >
        {m.profile_title()}
      </h1>
      <p>{m.profile_intro()}</p>
      <p>{m.release_meaning()}</p>
      <OutdatedNotice app={work} focusId="profile-heading" />
      <LeftInputs app={work} focusId="profile-heading" />
      <For each={data().profile.fields} keyed={(entry) => entry.field}>
        {(entry) => <FieldEntry work={work} field={entry()} />}
      </For>
      <PendingPurposes work={work} profile={data().profile} />
      <Proofs work={work} profile={data().profile} files={data().files} />
      <HistoryEntries entries={data().profile.history} />
    </>
  );
};

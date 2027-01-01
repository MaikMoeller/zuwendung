import { hintClass } from "@zuwendung/ui";
import { For } from "solid-js";
import { LeftInputs, OutdatedNotice } from "../antrag/form-state.tsx";
import type { FileInfo } from "../antrag/types.ts";
import type { Session } from "../api.ts";
import { get } from "../fit/load.ts";
import { createPage } from "../fit/page.ts";
import { showLogo } from "../frame/logo.ts";
import { Tabs } from "../frame/tabs.tsx";
import { HistoryEntries } from "../history.tsx";
import { m } from "../paraglide/messages.js";
import { FieldEntry } from "./field-entry.tsx";
import { LogoEntry } from "./logo.tsx";
import { PendingPurposes } from "./pending.tsx";
import { Proofs } from "./proofs.tsx";
import type { Profile } from "./types.ts";

export const loadProfile = async () => {
  const [profile, library, session] = await Promise.all([
    get<Profile>("/profil"),
    get<{ files: FileInfo[] }>("/vereinsunterlagen"),
    get<Session>("/session"),
  ]);
  // The frame shows a new logo as soon as this page does.
  showLogo(session.logo);
  return { profile, files: library.files };
};

export const ProfilePage = (props: { loaded: Awaited<ReturnType<typeof loadProfile>> }) => {
  const { work, data } = createPage(() => props.loaded, loadProfile);
  const details = () => (
    <>
      <p class={`${hintClass} mb-5`}>{m.release_meaning()}</p>
      <For each={data().profile.fields} keyed={(entry) => entry.field}>
        {(entry) => <FieldEntry work={work} field={entry()} />}
      </For>
      <PendingPurposes work={work} profile={data().profile} />
      <LogoEntry work={work} />
    </>
  );
  return (
    <>
      <h1
        class="text-balance font-semibold font-title text-[1.75rem]/[2.125rem] wrap-anywhere md:text-2xl"
        id="profile-heading"
        tabindex={-1}
      >
        {m.club_data()}
      </h1>
      <p class="text-muted-foreground text-sm">{m.profile_intro()}</p>
      <OutdatedNotice app={work} focusId="profile-heading" />
      <LeftInputs app={work} focusId="profile-heading" />
      <Tabs
        tabs={[
          { key: "angaben", label: m.profile_tab(), content: details },
          {
            key: "nachweise",
            label: m.proofs_title(),
            content: () => <Proofs work={work} profile={data().profile} files={data().files} />,
          },
          {
            key: "verlauf",
            label: m.history(),
            content: () => <HistoryEntries entries={data().profile.history} />,
          },
        ]}
      />
    </>
  );
};

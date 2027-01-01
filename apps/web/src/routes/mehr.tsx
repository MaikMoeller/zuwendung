import { createFileRoute, Link } from "@tanstack/solid-router";
import { cn, Icon, List, PageHead, rowClass } from "@zuwendung/ui";
import { ChevronRight, LogOut } from "lucide";
import { For } from "solid-js";
import { areaGroups } from "../frame/areas.ts";
import { signOut } from "../frame/sign-out.ts";
import { m } from "../paraglide/messages.js";

const More = () => (
  <div data-page class="max-w-2xl">
    <PageHead title={m.more()} />
    <For each={areaGroups}>
      {(group) => (
        <section class="mt-5">
          <h2 class="mb-2 font-semibold text-sm">{group.title()}</h2>
          <List>
            <For each={group.areas}>
              {(area) => (
                <li>
                  <Link to={area.to} class={rowClass}>
                    <Icon icon={area.icon} class="text-muted-foreground" />
                    <span class="grow">{area.label()}</span>
                    <Icon icon={ChevronRight} class="text-muted-foreground" />
                  </Link>
                </li>
              )}
            </For>
          </List>
        </section>
      )}
    </For>
    <div class="mt-5">
      <List>
        <li>
          <button
            type="button"
            class={cn(rowClass, "w-full text-left")}
            onClick={() => void signOut()}
          >
            <Icon icon={LogOut} class="text-muted-foreground" />
            {m.sign_out()}
          </button>
        </li>
        <li>
          <Link to="/rechtliches" class={rowClass}>
            <span class="grow">{m.legal()}</span>
            <Icon icon={ChevronRight} class="text-muted-foreground" />
          </Link>
        </li>
      </List>
    </div>
  </div>
);

export const Route = createFileRoute("/mehr")({ component: More });

import { createFileRoute, Link } from "@tanstack/solid-router";
import { Button, buttonClass, Icon, List, PageHead, rowClass } from "@zuwendung/ui";
import { ChevronRight, LogOut } from "lucide";
import { For } from "solid-js";
import { areaGroups } from "../frame/areas.ts";
import { signOut } from "../frame/sign-out.ts";
import { m } from "../paraglide/messages.js";

const More = () => (
  <div class="max-w-2xl">
    <PageHead title={m.more()} />
    <For each={areaGroups}>
      {(group) => (
        <section class="mt-5 first-of-type:mt-0">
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
    <div class="mt-5 grid grid-cols-2 gap-3">
      <Button variant="outline" onClick={() => void signOut()}>
        <Icon icon={LogOut} />
        {m.sign_out()}
      </Button>
      <Link to="/rechtliches" class={buttonClass({ variant: "outline" })}>
        {m.legal()}
      </Link>
    </div>
  </div>
);

export const Route = createFileRoute("/mehr")({ component: More });

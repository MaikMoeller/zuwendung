import { Link, useRouterState } from "@tanstack/solid-router";
import { cn, Icon, type IconNode, PageHead } from "@zuwendung/ui";
import { Check, ChevronRight, CircleAlert, CircleHelp, Lock, PenLine } from "lucide";
import type { Element } from "solid-js";
import { createEffect, createMemo, createSignal, For, onCleanup, Show, untrack } from "solid-js";
import { focus } from "../forms.tsx";
import { openTargets } from "../frame/tabs.tsx";
import { m } from "../paraglide/messages.js";
import type { App } from "./action.ts";
import { LeftInputs, OutdatedNotice } from "./form-state.tsx";
import { releaseState, shownPart } from "./part-state.ts";

type State = { icon: IconNode; tone: string; text: string };
export type Part = { key: string; label: string; state: State; content: () => Element };

/** What is stored for a part. Typed input does not count before it is saved. */
export const openState = (open: number): State =>
  open
    ? {
        icon: CircleAlert,
        tone: "text-warning",
        text: open === 1 ? m.part_open_one() : m.part_open({ count: open }),
      }
    : { icon: Check, tone: "text-success", text: m.part_clear() };

/** Blocks no approval, but is not settled either. */
export const unknownState = (): State => ({
  icon: CircleHelp,
  tone: "text-muted-foreground",
  text: m.unknown(),
});

const releaseStates = {
  blocked: (open: number): State => ({
    icon: Lock,
    tone: "text-muted-foreground",
    text: open === 1 ? m.release_blocked_one() : m.release_blocked({ count: open }),
  }),
  ready: (): State => ({
    icon: PenLine,
    tone: "text-muted-foreground",
    text: m.release_ready(),
  }),
  approved: (): State => ({ icon: Check, tone: "text-success", text: m.release_approved() }),
};
/** The part in which the version is checked, approved and sent, and the only one afterwards */
export const releasePart = (open: number, approved: boolean, content: () => Element): Part => ({
  key: "freigabe",
  label: m.release_title(),
  state: releaseStates[releaseState(open, approved)](open),
  content,
});

const createWide = () => {
  const query = matchMedia("(min-width: 48rem)");
  const [wide, setWide] = createSignal(query.matches);
  const update = () => setWide(query.matches);
  query.addEventListener("change", update);
  onCleanup(() => query.removeEventListener("change", update));
  return wide;
};

const linkId = (key: string) => `bereich-${key}`;
const search = (key: string) => ({ bereich: key }) as never;

const PartLink = (props: { part: Part; active: boolean; wide: boolean }) => (
  <li class={cn(props.part.key === "freigabe" && "lg:mt-2 lg:border-border lg:border-t lg:pt-2")}>
    <Link
      id={linkId(props.part.key)}
      to="."
      search={search(props.part.key)}
      replace={props.wide}
      resetScroll={false}
      aria-current={props.active ? "page" : undefined}
      class={cn(
        "flex min-h-row items-center gap-3 px-4 py-2.5 focus-visible:-outline-offset-2 md:rounded-md md:px-3",
        props.active ? "bg-accent-surface" : "hover:bg-muted",
      )}
    >
      <Icon icon={props.part.state.icon} class={props.part.state.tone} />
      <span class="min-w-0 grow">
        <span class="block font-semibold text-sm wrap-anywhere">{props.part.label}</span>
        <span class="block text-muted-foreground text-sm">{props.part.state.text}</span>
      </span>
      <Icon icon={ChevronRight} class="text-muted-foreground md:hidden" />
    </Link>
  </li>
);

const PartList = (props: { parts: Part[]; shown: string | undefined; wide: boolean }) => (
  <nav aria-label={m.parts_title()} class="min-w-0 self-start">
    <h2 class="mb-2 font-semibold text-base lg:sr-only">{m.parts_title()}</h2>
    <ul class="max-md:divide-y max-md:divide-border max-md:overflow-hidden max-md:rounded-lg max-md:border max-md:border-border md:max-lg:grid md:max-lg:grid-cols-2 md:max-lg:gap-1">
      <For each={props.parts} keyed={(part) => part.key}>
        {(part) => <PartLink part={part()} active={props.shown === part().key} wide={props.wide} />}
      </For>
    </ul>
  </nav>
);

const Path = (props: { akteId: string; name: string; page: string }) => {
  const link = "inline-flex min-h-tap items-center text-link hover:underline wrap-anywhere";
  return (
    <nav aria-label={m.breadcrumb()} class="max-md:hidden">
      <ol class="flex flex-wrap items-center gap-x-2 text-sm">
        <li>
          <Link to="/akten" class={link}>
            {m.cases()}
          </Link>
        </li>
        <li class="flex min-w-0 items-center gap-2">
          <span aria-hidden="true">/</span>
          <Link to="/akten/$id" params={{ id: props.akteId }} class={link}>
            {props.name}
          </Link>
        </li>
        <li aria-current="page" class="flex items-center gap-2 text-muted-foreground">
          <span aria-hidden="true">/</span>
          {props.page}
        </li>
      </ol>
    </nav>
  );
};

/** On phones each part is a view of its own, so the focus follows from view to view. */
const followPart = (shown: () => string | undefined, wide: () => boolean) => {
  const hash = useRouterState({ select: (state) => state.location.hash });
  createEffect(
    () => ({ key: shown(), wide: wide() }),
    (now, before) => {
      if (!before || now.wide || before.wide || now.key === before.key || untrack(hash)) return;
      if (!now.key) return focus(linkId(before.key ?? ""));
      window.scrollTo(0, 0);
      document
        .querySelector<HTMLElement>(`[data-tab="${now.key}"] h2`)
        ?.focus({ preventScroll: true });
    },
  );
};

/**
 * The page of an application or a report: what is open, the list of its parts and the open part.
 * All parts stay in the document, so typed input survives the change, and each is built only once.
 */
export const Sections = (props: {
  app: App;
  title: string;
  name: string;
  note: string;
  intro?: Element;
  /** What still has to be settled, or nothing once the page is locked */
  points: Element;
  parts: Part[];
}) => {
  const location = useRouterState({ select: (state) => state.location });
  const wide = createWide();
  const keys = () => props.parts.map(({ key }) => key);
  const several = () => props.parts.length > 1;
  const kept = createMemo<string | undefined>((before) => (several() ? before : keys()[0]));
  const shown = () => shownPart(keys(), location().search, { wide: wide(), kept: kept() });
  const named = () => {
    const { bereich } = location().search as { bereich?: string };
    return several() && keys().some((key) => key === bereich);
  };
  const overview = () => cn(named() && "max-md:hidden");
  openTargets((key) => ({ bereich: key }));
  followPart(shown, wide);
  return (
    <>
      <Path akteId={props.app.akteId} name={props.name} page={props.title} />
      <div class={cn(named() && "max-md:sr-only")}>
        <PageHead title={props.title} note={<span class="wrap-anywhere">{props.note}</span>} />
      </div>
      <Show when={named()}>
        <p class="mb-3 text-muted-foreground text-sm wrap-anywhere md:hidden">
          {props.title} · {props.name}
        </p>
      </Show>
      <div class={overview()}>{props.intro}</div>
      <OutdatedNotice app={props.app} focusId="content" />
      <LeftInputs app={props.app} focusId="content" />
      {/* Nothing stops a release after the deadline, so its warning has to be seen there too. */}
      <div class={cn(shown() !== "freigabe" && overview())}>{props.points}</div>
      <div
        class={cn(
          "mt-6 grid grid-cols-1 gap-x-10 gap-y-6",
          several() && "lg:grid-cols-[16.5rem_minmax(0,1fr)]",
        )}
      >
        <Show when={several()}>
          <div class={overview()}>
            <PartList parts={props.parts} shown={shown()} wide={wide()} />
          </div>
        </Show>
        <div class="min-w-0">
          <For each={props.parts} keyed={(part) => part.key}>
            {(part) => (
              <div data-tab={part().key} hidden={shown() !== part().key}>
                {untrack(() => part().content())}
              </div>
            )}
          </For>
        </div>
      </div>
    </>
  );
};

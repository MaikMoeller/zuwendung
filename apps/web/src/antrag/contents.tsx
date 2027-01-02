import { factsClass, hintClass, linkClass, typedTextClass } from "@zuwendung/ui";
import { For, Show } from "solid-js";
import { portalAddress } from "../../../../packages/foerderung/src/application.ts";
import { dateLabel, eurosLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { costLabel, TotalsText } from "./costs.tsx";
import { sizeLabel } from "./parts.tsx";
import type { Preview } from "./types.ts";

export const PortalLink = (props: { url: string }) => (
  <Show when={portalAddress(props.url)} fallback={props.url}>
    <a
      class={`inline-flex min-h-tap max-w-full items-center ${linkClass}`}
      href={props.url}
      target="_blank"
      rel="noopener noreferrer"
    >
      {props.url}
    </a>
  </Show>
);

type Sending = { way: Preview["way"]; from: string | null };
const emailOf = ({ way }: Sending) => (way?.kind === "email" ? way : undefined);

/** How the version goes out, as rows of a list of facts. */
export const WayFacts = (props: { view: Sending }) => {
  const email = () => emailOf(props.view);
  const portal = () => (props.view.way?.kind === "portal" ? props.view.way : undefined);
  const way = () => {
    const kind = props.view.way?.kind;
    if (kind === "email") return m.way_email();
    if (kind === "portal") return m.way_portal();
    return kind === "post" ? m.way_post() : m.unknown();
  };
  return (
    <>
      <div>
        <dt>{m.way_label()}</dt>
        <dd>{way()}</dd>
      </div>
      <Show when={email()}>
        {(mail) => (
          <>
            <div>
              <dt>{m.sender()}</dt>
              <dd>{props.view.from ?? m.unknown()}</dd>
            </div>
            <div>
              <dt>{m.recipient()}</dt>
              <dd>{mail().recipient || m.unknown()}</dd>
            </div>
            <div>
              <dt>{m.subject()}</dt>
              <dd>{mail().subject || m.unknown()}</dd>
            </div>
          </>
        )}
      </Show>
      <Show when={portal()}>
        {(target) => (
          <div>
            <dt>{m.portal_url()}</dt>
            <dd>
              <PortalLink url={target().url} />
            </dd>
          </div>
        )}
      </Show>
    </>
  );
};

export const CoverText = (props: { view: Sending }) => (
  <Show when={emailOf(props.view)}>
    {(mail) => (
      <>
        <h3 class="font-semibold wrap-anywhere">{m.cover_title()}</h3>
        <p class={typedTextClass}>{mail().body || m.unknown()}</p>
      </>
    )}
  </Show>
);

export const TextList = (props: { texts: Preview["texts"] }) => (
  <For each={props.texts} keyed={(text) => text.id}>
    {(text) => (
      <div class="grid grid-cols-1 gap-3 border-border border-t py-3 wrap-anywhere">
        <h4 class="font-semibold wrap-anywhere">{text().heading}</h4>
        <Show when={text().instruction}>
          <p class={`${hintClass} ${typedTextClass}`}>{text().instruction}</p>
        </Show>
        <p class={typedTextClass}>{text().text}</p>
        <p class={hintClass}>{m.characters({ count: text().characters })}</p>
      </div>
    )}
  </For>
);

export const FileList = (props: {
  pdf: { name: string; size: number } | null;
  files: Preview["files"];
  pdfHref: string;
  fileHref: (id: string) => string;
}) => (
  <>
    <h3 class="font-semibold wrap-anywhere">{m.files_title()}</h3>
    <ul class="divide-y divide-border rounded-lg border border-border *:flex *:flex-wrap *:items-center *:justify-between *:gap-3 *:px-4 *:py-3 *:wrap-anywhere">
      <Show when={props.pdf}>
        {(pdf) => (
          <li>
            <a
              class={`inline-flex min-h-tap max-w-full items-center ${linkClass}`}
              href={props.pdfHref}
              download
            >
              {pdf().name}
            </a>
            <span class={hintClass}>{sizeLabel(pdf().size)}</span>
          </li>
        )}
      </Show>
      <For each={props.files} keyed={(file) => file.id}>
        {(file) => (
          <li>
            <a
              class={`inline-flex min-h-tap max-w-full items-center ${linkClass}`}
              href={props.fileHref(file().id)}
              download
            >
              {file().name}
            </a>
            <span class={hintClass}>{sizeLabel(file().size)}</span>
          </li>
        )}
      </For>
    </ul>
    <Show when={!props.pdf && !props.files.length}>
      <p>{m.files_empty()}</p>
    </Show>
  </>
);

const Head = (props: { view: Preview }) => (
  <>
    <dl class={factsClass}>
      <WayFacts view={props.view} />
      <div>
        <dt>{m.club_name()}</dt>
        <dd>{props.view.club ?? m.unknown()}</dd>
      </div>
      <div>
        <dt>{m.field_name()}</dt>
        <dd>{props.view.name}</dd>
      </div>
      <div>
        <dt>{m.giver()}</dt>
        <dd>{props.view.giver ?? m.unknown()}</dd>
      </div>
      <div>
        <dt>{m.deadline()}</dt>
        <dd>{props.view.deadline ? dateLabel(props.view.deadline) : m.unknown()}</dd>
      </div>
    </dl>
    <CoverText view={props.view} />
  </>
);

/** Everything that leaves the app with this version. */
export const Contents = (props: {
  view: Preview;
  pdfHref: string;
  fileHref: (id: string) => string;
}) => (
  <>
    <Head view={props.view} />
    <h3 class="font-semibold wrap-anywhere">{m.texts_title()}</h3>
    <TextList texts={props.view.texts} />
    <h3 class="font-semibold wrap-anywhere">{m.cost_title()}</h3>
    <Show
      when={props.view.cost.items.length}
      fallback={<p>{props.view.cost.waived ? m.cost_waived() : m.unknown()}</p>}
    >
      <ul>
        <For each={props.view.cost.items}>
          {(item) => (
            <li class={typedTextClass}>
              {costLabel[item.kind]()}: {item.label}, {eurosLabel(item.cents)}
            </li>
          )}
        </For>
      </ul>
      <TotalsText totals={props.view.totals} />
    </Show>
    <FileList
      pdf={props.view.pdf}
      files={props.view.files}
      pdfHref={props.pdfHref}
      fileHref={props.fileHref}
    />
  </>
);

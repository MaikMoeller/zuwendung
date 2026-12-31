import { For, Show } from "solid-js";
import { portalAddress } from "../../../../packages/foerderung/src/application.ts";
import { dateLabel, eurosLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { costLabel, TotalsText } from "./costs.tsx";
import { sizeLabel } from "./parts.tsx";
import type { Preview } from "./types.ts";

export const PortalLink = (props: { url: string }) => (
  <Show when={portalAddress(props.url)} fallback={props.url}>
    <a href={props.url} target="_blank" rel="noopener noreferrer">
      {props.url}
    </a>
  </Show>
);

const Head = (props: { view: Preview }) => {
  const email = () => (props.view.way?.kind === "email" ? props.view.way : undefined);
  const portal = () => (props.view.way?.kind === "portal" ? props.view.way : undefined);
  const way = () => {
    const kind = props.view.way?.kind;
    if (kind === "email") return m.way_email();
    if (kind === "portal") return m.way_portal();
    return kind === "post" ? m.way_post() : m.unknown();
  };
  return (
    <>
      <dl class="facts">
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
      <Show when={email()}>
        {(mail) => (
          <>
            <h3>{m.cover_title()}</h3>
            <p class="record-text">{mail().body}</p>
          </>
        )}
      </Show>
    </>
  );
};

/** Everything that leaves the app with this version. */
export const Contents = (props: {
  view: Preview;
  pdfHref: string;
  fileHref: (id: string) => string;
}) => (
  <>
    <Head view={props.view} />
    <h3>{m.texts_title()}</h3>
    <For each={props.view.texts} keyed={(text) => text.id}>
      {(text) => (
        <div class="entry">
          <h4>{text().heading}</h4>
          <Show when={text().instruction}>
            <p class="hint record-text">{text().instruction}</p>
          </Show>
          <p class="record-text">{text().text}</p>
          <p class="hint">{m.characters({ count: text().characters })}</p>
        </div>
      )}
    </For>
    <h3>{m.cost_title()}</h3>
    <Show
      when={props.view.cost.items.length}
      fallback={<p>{props.view.cost.waived ? m.cost_waived() : m.unknown()}</p>}
    >
      <ul>
        <For each={props.view.cost.items}>
          {(item) => (
            <li class="record-text">
              {costLabel[item.kind]()}: {item.label}, {eurosLabel(item.cents)}
            </li>
          )}
        </For>
      </ul>
      <TotalsText totals={props.view.totals} />
    </Show>
    <h3>{m.files_title()}</h3>
    <ul class="entries">
      <Show when={props.view.pdf}>
        {(pdf) => (
          <li>
            <a href={props.pdfHref} download>
              {pdf().name}
            </a>
            <span class="hint">{sizeLabel(pdf().size)}</span>
          </li>
        )}
      </Show>
      <For each={props.view.files} keyed={(file) => file.id}>
        {(file) => (
          <li>
            <a href={props.fileHref(file().id)} download>
              {file().name}
            </a>
            <span class="hint">{sizeLabel(file().size)}</span>
          </li>
        )}
      </For>
    </ul>
    <Show when={!props.view.pdf && !props.view.files.length}>
      <p>{m.files_empty()}</p>
    </Show>
  </>
);

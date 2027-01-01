import { Link, useRouter } from "@tanstack/solid-router";
import { Button, buttonClass, StateMessage } from "@zuwendung/ui";
import { CircleAlert, CircleQuestionMark } from "lucide";
import { createAction } from "../antrag/action.ts";
import { busyState } from "../antrag/parts.tsx";
import { focus } from "../forms.tsx";
import { m } from "../paraglide/messages.js";

/** Loads the page again. The button is usually gone afterwards, so the page takes the focus. */
export const RetryButton = (props: { reset?: () => void }) => {
  const router = useRouter();
  const action = createAction();
  const retry = async () => {
    await action.run(async () => {
      await router.invalidate();
      props.reset?.();
      return true;
    });
    if (document.activeElement === document.body) focus("content");
  };
  return (
    <Button aria-disabled={busyState(action)} onClick={() => void retry()}>
      {m.retry()}
    </Button>
  );
};

/** What a page shows instead of its content if loading failed. Never the cause from inside. */
export const loadError = (title: () => string) => (props: { reset: () => void }) => (
  <div data-page>
    <StateMessage heading alert icon={CircleAlert} title={title()} text={m.load_failed_text()}>
      <RetryButton reset={props.reset} />
    </StateMessage>
  </div>
);

export const NotFound = () => (
  <div data-page>
    <StateMessage heading icon={CircleQuestionMark} title={m.not_found()}>
      <Link to="/" class={buttonClass()}>
        {m.home()}
      </Link>
    </StateMessage>
  </div>
);

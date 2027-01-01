import { Link, useRouter } from "@tanstack/solid-router";
import { Button, buttonClass, StateMessage } from "@zuwendung/ui";
import { CircleAlert, CircleQuestionMark } from "lucide";
import { m } from "../paraglide/messages.js";

/** What a page shows instead of its content if loading failed. Never the cause from inside. */
export const loadError = (title: () => string) => (props: { reset: () => void }) => {
  const router = useRouter();
  const retry = async () => {
    await router.invalidate();
    props.reset();
  };
  return (
    <div data-page>
      <StateMessage heading alert icon={CircleAlert} title={title()} text={m.load_failed_text()}>
        <Button onClick={() => void retry()}>{m.retry()}</Button>
      </StateMessage>
    </div>
  );
};

export const NotFound = () => (
  <div data-page>
    <StateMessage heading icon={CircleQuestionMark} title={m.not_found()}>
      <Link to="/" class={buttonClass()}>
        {m.home()}
      </Link>
    </StateMessage>
  </div>
);

import { Button, Dialog } from "@zuwendung/ui";
import { createSignal, flush, untrack } from "solid-js";
import { m } from "../paraglide/messages.js";

type Question = { text: string; action: string; answer: (yes: boolean) => void };

const [question, setQuestion] = createSignal<Question>();

const answer = (yes: boolean) => {
  const current = untrack(question);
  if (!current) return;
  setQuestion(undefined);
  // The dialog gives the focus back first, so whoever asked may move it on.
  flush();
  current.answer(yes);
};

/** Asks before something that cannot simply be undone. The text names what will happen. */
export const ask = (text: string, action: string) =>
  new Promise<boolean>((resolve) => {
    answer(false);
    setQuestion({ text, action, answer: resolve });
  });

/** Shows the question. It is there once, next to the page. */
export const AskDialog = () => (
  <Dialog
    open={Boolean(question())}
    title={question()?.action ?? ""}
    closeLabel={m.cancel()}
    onClose={() => answer(false)}
  >
    <p class="whitespace-pre-line text-sm wrap-anywhere">{question()?.text}</p>
    <div class="mt-5 flex flex-wrap justify-end gap-2">
      <Button autofocus onClick={() => answer(false)}>
        {m.cancel()}
      </Button>
      <Button variant="primary" onClick={() => answer(true)}>
        {question()?.action}
      </Button>
    </div>
  </Dialog>
);

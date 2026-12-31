import type { Attempt } from "./subject.ts";

type State = Pick<Attempt, "id" | "status">;

// A mail this process still has in hand may arrive, so nobody may resolve it yet.
const running = new Set<string>();
export const whileRunning = async <T>(id: string, run: () => Promise<T>) => {
  running.add(id);
  try {
    return await run();
  } finally {
    running.delete(id);
  }
};

// During an update a second instance shares the database and cannot see that map. A delivery ends
// after 40 seconds at the latest (mail.ts), so this long after this process first saw it, nobody
// works on it anymore, whoever started it. The outcome was never recorded and a person decides.
// The wall clock may be corrected at any time, so only the time this process has run counts.
const sendLimitMs = 120_000;
const firstSeen = new Map<string, number>();
export const submissionStatus = ({ id, status }: State) => {
  if (status !== "sending" || running.has(id)) return status;
  const uptime = performance.now();
  const since = firstSeen.get(id) ?? uptime;
  firstSeen.set(id, since);
  return uptime - since > sendLimitMs ? "uncertain" : status;
};
/** Starts the wait for deliveries that an earlier or another instance left open. */
export const watchSending = (open: State[]) => {
  for (const attempt of open) submissionStatus(attempt);
};

export const copyStatus = ({ id, copyStatus: status }: Pick<Attempt, "id" | "copyStatus">) =>
  status === "pending" && !running.has(id) ? "failed" : status;

/** Nothing may change while a mail is on its way or nobody knows whether it arrived. */
export const inDelivery = (attempt: Pick<Attempt, "status"> | null) =>
  attempt?.status === "sending" || attempt?.status === "uncertain";

export const publicAttempt = (attempt: Attempt, messageId: string | null | undefined) => ({
  ...attempt,
  status: submissionStatus(attempt),
  copyStatus: copyStatus(attempt),
  messageId: messageId ?? null,
});

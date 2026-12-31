import type { Words } from "../antrag/words.ts";
import { m } from "../paraglide/messages.js";

export const reportWords: Words = {
  stale: m.report_stale,
  revoked: m.report_revoked_again,
  texts: m.report_texts_title,
  sendNeedsApproval: m.report_send_needs_approval,
  send: m.report_send,
  sendConfirm: m.report_send_confirm,
  sending: m.report_delivery_sending,
  sent: m.report_delivery_sent,
  arrivedConfirm: m.report_arrived_confirm,
  submit: m.report_submit,
};

import { m } from "../paraglide/messages.js";

/** What the shared sections call the thing that gets approved and sent. */
export const applicationWords = {
  stale: m.application_stale,
  revoked: m.approval_revoked_notice,
  texts: m.texts_title,
  sendNeedsApproval: m.send_needs_approval,
  send: m.send_application,
  sendConfirm: m.send_confirm,
  sending: m.delivery_sending,
  sent: m.delivery_sent,
  arrivedConfirm: m.arrived_confirm,
  submit: m.submit_application,
};
export type Words = typeof applicationWords;

import { m } from "../paraglide/messages.js";
import type { Column } from "./rows.tsx";

export const sourceColumns: Column[] = [
  { key: "url", label: m.giver_source_url, type: "url", required: true, maxlength: 2000 },
  { key: "checkedOn", label: m.giver_checked_on, type: "date" },
  { key: "nextCheckOn", label: m.giver_next_check, type: "date" },
];
export const personColumns: Column[] = [
  { key: "name", label: m.giver_person_name, required: true, maxlength: 200 },
  { key: "role", label: m.giver_person_role, maxlength: 200 },
  { key: "email", label: m.giver_person_email, type: "email", maxlength: 254 },
  { key: "phone", label: m.giver_person_phone, type: "tel", maxlength: 100 },
];
export const contactColumns: Column[] = [
  { key: "date", label: m.giver_contact_date, type: "date", required: true },
  { key: "who", label: m.giver_contact_who, required: true, maxlength: 200 },
  { key: "what", label: m.giver_contact_what, required: true, maxlength: 2000 },
];

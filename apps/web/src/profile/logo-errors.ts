import { m } from "../paraglide/messages.js";

/** Names the part the server refused, so whoever made the file can find it. */
const part = (answer: object) => {
  const detail = "detail" in answer ? answer.detail : undefined;
  return typeof detail === "string"
    ? m.logo_error_part({ name: detail })
    : m.logo_error_declaration();
};

/** Why the server did not take the file as a logo, and what helps */
export const logoErrors: Record<string, (answer: object) => string> = {
  too_large: () => m.logo_error_size(),
  logo_too_large: () => m.logo_error_size(),
  invalid_input: () => m.logo_missing(),
  logo_encoding: () => m.logo_error_encoding(),
  logo_not_svg: () => m.logo_error_kind(),
  logo_malformed: () => m.logo_error_broken(),
  logo_doctype: () => m.logo_error_declaration(),
  logo_instruction: () => m.logo_error_declaration(),
  logo_entity: () => m.logo_error_declaration(),
  logo_element: part,
  logo_attribute: part,
  logo_reference: () => m.logo_error_reference(),
  logo_style: () => m.logo_error_style(),
  logo_nested_use: () => m.logo_error_nested(),
  logo_too_complex: () => m.logo_error_complex(),
};

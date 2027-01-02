import { m } from "../paraglide/messages.js";
import type { Draft, OpenPoint, Preview } from "./types.ts";

export const describePoint = (point: OpenPoint, preview: Preview) => {
  const text = () => preview.texts.find((entry) => "id" in point && entry.id === point.id);
  switch (point.code) {
    case "way_missing":
      return { href: "#weg", label: m.point_way_missing() };
    case "way_incomplete":
      return { href: "#weg", label: m.point_way_incomplete() };
    case "text_missing":
      return { href: "#texte", label: m.point_text_missing() };
    case "text_empty":
      return {
        href: `#text-${point.id}`,
        label: m.point_text_empty({ name: text()?.heading ?? "" }),
      };
    case "text_too_long":
      return {
        href: `#text-${point.id}`,
        label: m.point_text_long({ name: text()?.heading ?? "" }),
      };
    case "question_open":
      return {
        href: `#question-${point.id}`,
        label: m.point_question({
          question: preview.questions.find((entry) => entry.id === point.id)?.question ?? "",
        }),
      };
    case "cost_missing":
      return { href: "#kostenplan", label: m.point_cost_missing() };
    case "cost_unbalanced":
      return { href: "#kostenplan", label: m.point_cost_unbalanced() };
    case "attachments_too_large":
      return { href: "#anlagen", label: m.attachments_too_large() };
    case "pdf_unsupported":
      return { href: "#texte", label: m.point_character({ character: point.character }) };
  }
};

export const describeHints = (draft: Draft) =>
  draft.hints.map((hint) =>
    hint.code === "deadline_expired"
      ? m.hint_deadline()
      : m.hint_document({ name: draft.files.find((file) => file.id === hint.id)?.name ?? "" }),
  );

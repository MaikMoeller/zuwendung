import { randomUUID } from "node:crypto";
import type { Application } from "@zuwendung/foerderung";
import type { z } from "zod";
import type * as input from "../application/input.ts";

/** What applications and reports share. An accessName means that an assistant wrote it. */
type Content = Pick<Application, "way" | "texts" | "questions">;
type Failure = { error: "not_found" | "invalid_input" };
export type Edit = <C extends Content>(content: C) => C | Failure;
export type WriteContent<T> = (
  actorId: string,
  id: string,
  version: number,
  edit: Edit,
  accessName?: string,
) => T;

const setText =
  ({ version: _version, position, textId, ...text }: z.infer<typeof input.writeText>): Edit =>
  (content) => {
    const texts = [...content.texts];
    const index = textId ? texts.findIndex((entry) => entry.id === textId) : -1;
    if (textId && index < 0) return { error: "not_found" };
    if (index >= 0) texts.splice(index, 1);
    if (texts.length >= 100 || (position !== undefined && position > texts.length))
      return { error: "invalid_input" };
    texts.splice(position ?? (index < 0 ? texts.length : index), 0, {
      id: textId ?? randomUUID(),
      ...text,
    });
    return { ...content, texts };
  };

const dropText =
  (textId: string): Edit =>
  (content) => {
    const texts = content.texts.filter((entry) => entry.id !== textId);
    return texts.length === content.texts.length ? { error: "not_found" } : { ...content, texts };
  };

const setCover =
  ({ version: _version, ...mail }: z.infer<typeof input.writeCover>): Edit =>
  (content) =>
    content.way?.kind === "email"
      ? { ...content, way: { ...content.way, ...mail } }
      : { error: "invalid_input" };

export const addQuestion =
  (question: string): Edit =>
  (content) =>
    content.questions.length >= 200
      ? { error: "invalid_input" }
      : {
          ...content,
          questions: [
            ...content.questions,
            { id: randomUUID(), question, status: "offen", answer: "" },
          ],
        };

const answerQuestion =
  (
    questionId: string,
    { version: _version, ...resolution }: z.infer<typeof input.resolveQuestion>,
  ): Edit =>
  (content) =>
    content.questions.some((entry) => entry.id === questionId)
      ? {
          ...content,
          questions: content.questions.map((entry) =>
            entry.id === questionId ? { ...entry, ...resolution } : entry,
          ),
        }
      : { error: "not_found" };

export const contentEdits = <T>(write: WriteContent<T>) => ({
  setWay: (actor: string, id: string, { version, way }: z.infer<typeof input.setWay>) =>
    write(actor, id, version, (content) => ({ ...content, way })),
  writeText: (
    actor: string,
    id: string,
    edit: z.infer<typeof input.writeText>,
    accessName?: string,
  ) => write(actor, id, edit.version, setText(edit), accessName),
  removeText: (actor: string, id: string, version: number, textId: string) =>
    write(actor, id, version, dropText(textId)),
  writeCover: (
    actor: string,
    id: string,
    edit: z.infer<typeof input.writeCover>,
    accessName?: string,
  ) => write(actor, id, edit.version, setCover(edit), accessName),
  askQuestion: (
    actor: string,
    id: string,
    { version, question }: z.infer<typeof input.askQuestion>,
    accessName?: string,
  ) => write(actor, id, version, addQuestion(question), accessName),
  resolveQuestion: (
    actor: string,
    id: string,
    questionId: string,
    edit: z.infer<typeof input.resolveQuestion>,
  ) => write(actor, id, edit.version, answerQuestion(questionId, edit)),
});

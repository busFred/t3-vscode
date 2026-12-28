import type { AssistantCitation } from "@t3tools/contracts/assistantCitations";
import {
  serializeAssistantCitation,
  withAssistantCitationComment,
} from "@t3tools/shared/assistantCitations";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { Step, StepResult } from "@tiptap/pm/transform";
import { removeInlineContextReference } from "./inlineContextReferences.ts";

/**
 * Pictures of a draft that no word names, joining or leaving it. The step changes no text: it puts
 * them into the undo history, so undo and redo move them with the change they came or went with.
 */
class DraftPicturesStep extends Step {
  readonly pictureIds: ReadonlyArray<string>;
  readonly joins: boolean;
  constructor(pictureIds: ReadonlyArray<string>, joins: boolean) {
    super();
    this.pictureIds = pictureIds;
    this.joins = joins;
  }
  override apply(doc: ProseMirrorNode) {
    return StepResult.ok(doc);
  }
  override invert() {
    return new DraftPicturesStep(this.pictureIds, !this.joins);
  }
  override map() {
    return this;
  }
  override toJSON() {
    return { stepType: "draftPictures", pictureIds: this.pictureIds, joins: this.joins };
  }
}

export interface DraftPictureMove {
  readonly pictureIds: ReadonlyArray<string>;
  readonly joins: boolean;
}

export function moveDraftPictures(tr: Transaction, { pictureIds, joins }: DraftPictureMove) {
  return pictureIds.length > 0 ? tr.step(new DraftPicturesStep(pictureIds, joins)) : tr;
}

/**
 * Takes the labels of something the user removed beside the text, with the space after each. A
 * picture leaves in the same step, so undo brings back both. Words from `keptWords` stay as text.
 */
export function removeDraftLabels(
  tr: Transaction,
  contextIds: ReadonlyArray<string>,
  pictureIds: ReadonlyArray<string>,
  keptWords: (label: ProseMirrorNode, pos: number) => string | null = () => null,
) {
  const labels: number[] = [];
  tr.doc.descendants((node, pos) => {
    if (contextIds.includes(node.attrs.contextId)) labels.push(pos);
    if (node.type.name === "composer-citation") {
      const citation = node.attrs.citation as AssistantCitation;
      const comment = contextIds.reduce(
        (text, contextId) => removeInlineContextReference(text, contextId).prompt,
        citation.comment ?? "",
      );
      if (comment === (citation.comment ?? "")) return;
      const next = withAssistantCitationComment(citation, comment);
      tr.setNodeMarkup(pos, undefined, {
        ...node.attrs,
        citation: next,
        source: serializeAssistantCitation(next),
      });
    }
  });
  for (const pos of labels.reverse()) {
    const end = pos + 1;
    const label = tr.doc.nodeAt(pos);
    const words = label && keptWords(label, pos);
    if (words) {
      tr.replaceWith(pos, end, tr.doc.type.schema.text(words, label.marks));
      continue;
    }
    const isBeforeSpace = tr.doc.resolve(end).nodeAfter?.text?.startsWith(" ") === true;
    const isAfterSpace = tr.doc.resolve(pos).nodeBefore?.text?.endsWith(" ") === true;
    tr.delete(!isBeforeSpace && isAfterSpace ? pos - 1 : pos, isBeforeSpace ? end + 1 : end);
  }
  return moveDraftPictures(tr, { pictureIds, joins: false });
}

export function draftPictureMoves(tr: Transaction): ReadonlyArray<DraftPictureMove> {
  return tr.steps.filter((step) => step instanceof DraftPicturesStep);
}

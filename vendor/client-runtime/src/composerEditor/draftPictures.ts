import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { Step, StepResult } from "@tiptap/pm/transform";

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

export function draftPictureMoves(tr: Transaction): ReadonlyArray<DraftPictureMove> {
  return tr.steps.filter((step) => step instanceof DraftPicturesStep);
}

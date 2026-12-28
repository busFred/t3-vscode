import type { Node as DocumentNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { Step, StepResult } from "@tiptap/pm/transform";
import type { ViewDraft } from "../../shared/viewDraft";

/** What of a draft does not stand in its text: what its labels stand for, and the time a saved message had. */
export type Beside = Pick<ViewDraft, "contexts" | "sendAt">;
export interface BesideChange { readonly before: Beside; readonly after: Beside }

/** Changes no text, like the shared step for pictures. It puts what the text's labels stand for into the undo history, with the edit that changed it. */
class BesideStep extends Step {
  readonly change: BesideChange;
  constructor(change: BesideChange) { super(); this.change = change; }
  override apply(doc: DocumentNode) { return StepResult.ok(doc); }
  override invert() { return new BesideStep({ before: this.change.after, after: this.change.before }); }
  override map() { return this; }
  override toJSON() { return { stepType: "draftBeside", ...this.change }; }
}
export const changeBeside = (tr: Transaction, change: BesideChange): Transaction => tr.step(new BesideStep(change));
/** What stands beside the text after this transaction, when that changed with it. */
export const besideAfter = (tr: Transaction): Beside | undefined => tr.steps.findLast((step) => step instanceof BesideStep)?.change.after;

/** Null when nothing changed. The same reply chosen again is a new object that says the same. */
export function besideChange({ contexts, sendAt }: Beside, next: Beside): BesideChange | null {
  const same = sendAt === next.sendAt && (contexts === next.contexts || contexts.length === next.contexts.length && contexts.every((context, index) => context === next.contexts[index] || JSON.stringify(context) === JSON.stringify(next.contexts[index])));
  return same ? null : { before: { contexts, ...(sendAt ? { sendAt } : {}) }, after: { contexts: next.contexts, ...(next.sendAt ? { sendAt: next.sendAt } : {}) } };
}
export const withBeside = <D extends ViewDraft>({ sendAt: _time, ...draft }: D, beside: Beside) => ({ ...draft, ...beside });
/** The time a saved message had goes with its text, however that left the box. */
export function withoutLostTime<D extends ViewDraft>(draft: D): Omit<D, "sendAt"> & Pick<ViewDraft, "sendAt"> {
  if (!draft.sendAt || draft.text) return draft;
  const { sendAt: _time, ...untimed } = draft; return untimed;
}

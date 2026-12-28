import type { MessageField } from "./MessageField";

/** The message box's field, for code that has no part in drawing it, and for the checks. */
export const messageField = (page: ParentNode = document): MessageField | undefined => page.querySelector<HTMLElement>('.composer-field [aria-label="Message"]')?.messageField;
/** The fields of drafts that are out of view, so that undo goes on where it was. The draft decides: a field with another text than it begins anew. */
const kept = new Map<string, MessageField>(), MAX_KEPT = 10;
export function keepField(draftKey: string, field: MessageField): void {
  kept.get(draftKey)?.destroy(); kept.delete(draftKey); kept.set(draftKey, field);
  if (kept.size > MAX_KEPT) { const [oldest, gone] = kept.entries().next().value!; kept.delete(oldest); gone.destroy(); }
}
export function keptField(draftKey: string): MessageField | undefined { const field = kept.get(draftKey); kept.delete(draftKey); return field; }
export function dropKeptFields(): void { for (const field of kept.values()) field.destroy(); kept.clear(); }
declare global { interface HTMLElement { messageField?: MessageField } }

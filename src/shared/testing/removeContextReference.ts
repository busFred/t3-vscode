import { collectComposerContextReferences, replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { isRecordContext, type ComposerContext } from "../composerContext.js";
import { fileReferenceOccurrences } from "../references.js";

/** What is left of a draft's text once the label of `context` is deleted. */
export function removeContextReference(text: string, context: ComposerContext): string {
  if (context.type === "file" && context.inlineText) {
    for (const match of fileReferenceOccurrences(text, [context]).reverse()) text = text.slice(0, match.start) + text.slice(match.end);
    return text;
  }
  if (isRecordContext(context)) {
    // The space the reply was inserted with goes too, so the message does not start with one.
    const tokens = collectComposerContextReferences(text).filter((reference) => reference.kind === context.type && reference.contextId === context.record.contextId);
    for (const token of tokens.reverse()) text = text.slice(0, token.start) + text.slice(token.end + (text[token.end] === " " ? 1 : 0));
    return text;
  }
  return context.type === "assistant" && context.contextId ? replaceComposerContextReferences(text, (reference) => reference.kind === "assistant-quote" && reference.contextId === context.contextId ? "" : reference.source) : text;
}

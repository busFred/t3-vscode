/**
 * Typed question answers that were never sent (T3 0.1.10): when Stop cancels an open question, or the provider
 * times it out, the text the person wrote moves to the conversation's composer draft instead of vanishing.
 */
const SEPARATOR = "\n\n";

/** `prompt` with `customAnswer` appended after a blank line; nothing changes for an empty answer. Both stay as they were typed, also their spaces. */
export function carryDisplacedCustomAnswerIntoPrompt(prompt: string, customAnswer: string | undefined): string {
  if (!customAnswer?.trim()) return prompt;
  return prompt + (prompt === "" || prompt.endsWith(SEPARATOR) ? "" : prompt.endsWith("\n") ? "\n" : SEPARATOR) + customAnswer;
}

/** Carries each answer in order, so several unsent questions land as separate paragraphs. */
export function carryUnsentAnswersIntoPrompt(prompt: string, customAnswers: ReadonlyArray<string | undefined>): string {
  return customAnswers.reduce<string>((next, answer) => carryDisplacedCustomAnswerIntoPrompt(next, answer), prompt);
}

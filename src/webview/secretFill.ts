/**
 * T3 Code 0.1.17: a single pasted key fills the open secret request's empty field instead of
 * becoming a chip. Mounted secret cards register here by thread; the newest one that is still
 * empty takes the value. The user still chooses whether to save it.
 */
type FillSecret = (value: string) => boolean;
const cards = new Map<string, Set<FillSecret>>();

export function registerSecretFill(threadId: string, fill: FillSecret): () => void {
  const set = cards.get(threadId) ?? new Set<FillSecret>();
  cards.set(threadId, set.add(fill));
  return () => { set.delete(fill); if (!set.size) cards.delete(threadId); };
}

export function fillPendingSecretRequest(threadId: string, value: string): boolean {
  const set = cards.get(threadId);
  return set ? [...set].reverse().some((fill) => fill(value)) : false;
}

/**
 * Broadcast mode's detection, from T3 Code 0.1.17's `useBroadcastMode` (#57681): emails, IPv4 and
 * IPv6 addresses, API keys and tokens, and money amounts. The webview paints over matches; native
 * VS Code surfaces, which only take strings, show them replaced.
 */
export const SENSITIVE = new RegExp(
  [
    /[\w.+%-]{1,64}@[\w.-]+\.[a-z]{2,}/,
    /\b(?:\d{1,3}\.){3}\d{1,3}\b/,
    /(?:[\da-f]{0,4}:){3,7}[\da-f]{0,4}|[\da-f]{0,4}::[\da-f]{1,4}\b/,
    /\b(?:sk[-_]|gh[pousr]_|github_pat_|glpat-|xox[baprs]-|AIza|AKIA|npm_|hf_)[\w-]{8,}/,
    /\b(?:bearer\s+|[\w-]{0,64}(?:api[_-]?key|token|password|secret)\b["']?\s*[:=]\s*["']?)[\w.+/%=~-]{6,}/,
    /(?:US\$|[$€£])\s?\d[\d,.\u00a0\u202f]*|\b\d[\d,.\u00a0\u202f]{0,32}\s?(?:US\$|\$US\b|[$€£]|USD\b)/,
  ].map((pattern) => pattern.source).join("|"),
  "gi",
);

/** A fixed-width placeholder, so the length of what was hidden does not show either. */
export const MASK = "•••••";
export function maskSensitiveText(text: string): string {
  return text.replace(SENSITIVE, MASK);
}

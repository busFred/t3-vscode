// `URL.parse` and `URL.canParse` are missing before Safari 17/18, and client code ships unpolyfilled.
export function parseUrl(value: string, base?: string): URL | null {
  try {
    return new URL(value, base);
  } catch {
    return null;
  }
}

export function isWebUrl(value: string): boolean {
  const protocol = parseUrl(value)?.protocol;
  return protocol === "http:" || protocol === "https:";
}

/** One spelling for addresses that are the same: `URL` normalization, no trailing slash on the path. */
export function canonicalAddress(value: string): string {
  const parsed = parseUrl(value);
  if (parsed === null) return value;
  parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  return parsed.href;
}

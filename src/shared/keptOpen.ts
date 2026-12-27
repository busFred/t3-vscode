/** What the user opened and closed in a session list, by session: "" is the session itself, other rows are its groups. */
export interface KeptRows { readonly seen: number; readonly rows: Readonly<Record<string, boolean>> }
export type KeptOpen = Readonly<Record<string, KeptRows>>;
const DAY_MS = 86_400_000, KEEP_DAYS = 60, MAX_SESSIONS = 300, MAX_ROWS = 60;

/** From a webview's saved state, so checked. */
export function readKeptOpen(saved: unknown): KeptOpen {
  if (typeof saved !== "object" || saved === null) return {};
  return Object.fromEntries(Object.entries(saved as Record<string, Partial<KeptRows> | null>).filter((entry): entry is [string, KeptRows] => {
    const value = entry[1];
    return typeof value?.seen === "number" && typeof value.rows === "object" && value.rows !== null && Object.values(value.rows).every((open) => typeof open === "boolean");
  }));
}
/** `listed` are the sessions there are now. One that is gone, or on a machine that is away, keeps its rows for sixty days. */
export function turnKeptOpen(kept: KeptOpen, session: string, row: string, open: boolean, listed: ReadonlySet<string>, now: number): KeptOpen {
  const today = Math.floor(now / DAY_MS), next = new Map(Object.entries(kept)), rows = { ...next.get(session)?.rows, [row]: open };
  // The rows turned longest ago start as they would again; the session's own stays.
  const names = Object.keys(rows).filter((name) => name !== "" && name !== row); for (const name of names.slice(0, Math.max(0, names.length + 1 - MAX_ROWS))) delete rows[name];
  // A session starts closed, so only an open one is worth a note.
  if (row === "" && !open) delete rows[""];
  next.delete(session);
  if (Object.keys(rows).length) next.set(session, { seen: today, rows });
  return Object.fromEntries([...next].map(([id, value]) => [id, listed.has(id) ? { ...value, seen: today } : value] as const).filter(([, { seen }]) => today - seen <= KEEP_DAYS).slice(-MAX_SESSIONS));
}
/** Each of these sessions closes as by hand: the groups inside stay as the user left them. */
export function closeKeptOpen(kept: KeptOpen, sessions: ReadonlySet<string>): KeptOpen {
  return Object.fromEntries(Object.entries(kept).flatMap(([id, value]) => {
    if (!sessions.has(id) || !value.rows[""]) return [[id, value]];
    const { "": _open, ...rows } = value.rows;
    return Object.keys(rows).length ? [[id, { ...value, rows }]] : [];
  }));
}

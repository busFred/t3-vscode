import type { HostStateSnapshot } from "../shared/bridge";

/**
 * The newest host state this webview has received, set when it arrives rather than when React renders it, so a check
 * made just before an edit sees a machine or permission change that has not rendered yet.
 */
let latest: HostStateSnapshot | null = null;
export function receiveHostState(next: HostStateSnapshot): void { if (!latest || latest.revision <= next.revision) latest = next; }
export function latestHostState(): HostStateSnapshot | null { return latest; }

import { dpopAuth, type ConnectionAuth } from "./connectionAuth.js";
import { importDeviceKey } from "./deviceKey.js";
import { renewDpopToken } from "./environmentAuth.js";
import type { PairedSession } from "./pairing.js";

const RENEW_BEFORE_MS = 5 * 60_000;

/** How the local server is asked: with the stored bearer token, or with a key-bound one that renews itself. */
export async function localSessionAuth(session: PairedSession, save: (session: PairedSession) => Promise<void>, renew: typeof renewDpopToken = renewDpopToken): Promise<string | ConnectionAuth> {
  if (!session.dpopKey) return session.accessToken;
  const key = await importDeviceKey(session.dpopKey);
  let current = session;
  let renewing: Promise<void> | null = null;
  return dpopAuth(key, async () => {
    if (current.expiresAt - RENEW_BEFORE_MS <= Date.now()) {
      renewing ??= (async () => {
        const token = await renew({ httpBaseUrl: current.origin, accessToken: current.accessToken }, key);
        current = { ...current, ...token };
        // Another window's copy stays usable: renewing leaves the session itself in place.
        await save(current).catch(() => undefined);
      })().finally(() => { renewing = null; });
      try { await renewing; }
      catch (cause) { if (current.expiresAt <= Date.now()) throw cause; }
    }
    return { token: current.accessToken, expiresAt: current.expiresAt };
  });
}

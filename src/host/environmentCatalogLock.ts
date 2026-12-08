import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import { hostname } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const CATALOG_STALE_MS = 30_000;
const PAIRING_STALE_MS = 300_000;
const code = (error: unknown) => (error as NodeJS.ErrnoException)?.code;
const gone = (error: unknown) => code(error) === "ENOENT";
const occupied = (error: unknown) => ["EEXIST", "ENOTEMPTY"].includes(code(error) ?? "");
const host = hostname();
const validToken = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value);

/** One lock directory per operation, shared by extension hosts in the same profile. */
export async function tryAcquireCatalogLock(root: string, identity: string): Promise<(() => Promise<void>) | null> {
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  const lock = join(root, createHash("sha256").update(identity).digest("hex"));
  const ownerFile = join(lock, "owner.json");
  const staleMs = identity === "catalog" ? CATALOG_STALE_MS : PAIRING_STALE_MS;
  const token = randomUUID();
  const candidate = join(root, `${token}.owner`);
  const readOwner = async () => {
    const file = await fs.open(ownerFile, "r");
    try {
      const owner = JSON.parse(await file.readFile("utf8")) as { host?: string; pid?: number; token?: string } | null;
      if (!owner || !validToken(owner.token) || typeof owner.host !== "string" || !Number.isInteger(owner.pid) || owner.pid! <= 0) {
        throw new Error("Invalid environment catalog lock owner");
      }
      return { host: owner.host, pid: owner.pid!, token: owner.token, stale: Date.now() - (await file.stat()).mtimeMs >= staleMs };
    } finally { await file.close(); }
  };
  const retire = async (owner: string): Promise<boolean> => {
    try {
      // Retain the nonempty tombstone so racing stale observers cannot rename a new live lock.
      await fs.rename(lock, `${lock}.dead-${owner}`);
      return true;
    } catch (error) {
      if (gone(error) || occupied(error) || code(error) === "EPERM") return false;
      throw error;
    }
  };
  const statIfPresent = (path: string) => fs.stat(path).catch(error => { if (gone(error)) return undefined; throw error; });
  const fingerprint = (stat: Awaited<ReturnType<typeof fs.stat>>) => JSON.stringify([stat.dev, stat.ino, stat.birthtimeMs, stat.mtimeMs]);
  const recoverDamagedOwner = async (): Promise<boolean> => {
    const directory = await statIfPresent(lock);
    if (!directory) return true;
    const owner = await statIfPresent(ownerFile);
    if (Date.now() - (owner ?? directory).mtimeMs < staleMs) return false;
    if (!owner) {
      // rmdir safely recovers an empty lock without racing a late owner publication.
      try { await fs.rmdir(lock); return true; }
      catch (error) { if (gone(error)) return true; if (!occupied(error)) throw error; }
    }
    // All contenders observing the same damaged lock must share one replacement token.
    // Keep the marker alongside the tombstone so a delayed observer cannot retire a live replacement.
    const observed = JSON.stringify([fingerprint(directory), owner && fingerprint(owner)]);
    const recoveryFile = `${lock}.recovery-${createHash("sha256").update(observed).digest("hex")}`;
    try { await fs.link(candidate, recoveryFile); }
    catch (error) { if (!occupied(error)) throw error; }
    const recovery = JSON.parse(await fs.readFile(recoveryFile, "utf8")) as { recoveryToken: string };
    if (!validToken(recovery.recoveryToken)) throw new Error("Invalid environment catalog recovery token");
    const currentDirectory = await statIfPresent(lock), currentOwner = await statIfPresent(ownerFile);
    if (!currentDirectory || observed !== JSON.stringify([fingerprint(currentDirectory), currentOwner && fingerprint(currentOwner)])) return true;
    return retire(recovery.recoveryToken);
  };
  // Publish the complete owner atomically. Only one contender can publish into a replacement
  // for an abandoned empty directory.
  await fs.writeFile(candidate, JSON.stringify({ host, pid: process.pid, token, recoveryToken: randomUUID() }), { flag: "wx", mode: 0o600 });
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await fs.mkdir(lock, { mode: 0o700 });
        try { await fs.link(candidate, ownerFile); }
        catch (error) { if (gone(error) || occupied(error)) continue; throw error; }
        let released = false;
        let releasing: Promise<void> | undefined;
        let unlinked = false;
        const release = async () => {
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              if (!unlinked) {
                const owner = await readOwner();
                if (owner.token !== token) return;
                // An expired owner must retire through the same tombstone as a stale observer.
                if (owner.stale) { if (await retire(token)) return; else continue; }
                await fs.unlink(ownerFile);
                unlinked = true;
              }
              await fs.rmdir(lock);
              return;
            } catch (error) {
              if (gone(error) || occupied(error)) return;
              await delay(25);
            }
          }
          const owner = await readOwner().catch(error => { if (gone(error)) return undefined; throw error; });
          if (owner?.token === token || (!owner && unlinked)) {
            if (owner?.stale) { if (!await retire(token)) throw new Error("Could not retire environment catalog lock"); }
            else await fs.rm(lock, { recursive: true, force: true });
          }
        };
        return async () => {
          if (released) return;
          releasing ??= release().then(() => { released = true; }).finally(() => { releasing = undefined; });
          await releasing;
        };
      } catch (error) { if (!occupied(error)) throw error; }
      const owner = await readOwner().catch(() => undefined);
      if (!owner) {
        if (!await recoverDamagedOwner()) return null;
        continue;
      }
      let dead = owner.stale;
      if (!dead && owner.host === host) {
        try { process.kill(owner.pid, 0); }
        catch (error) {
          if (code(error) !== "EPERM" && code(error) !== "ESRCH") throw error;
          dead = code(error) === "ESRCH";
        }
      }
      if (!dead) return null;
      await retire(owner.token);
    }
    return null;
  } finally { await fs.unlink(candidate); }
}

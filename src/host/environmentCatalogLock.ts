import { createHash, randomUUID } from "node:crypto";
import * as fs from "node:fs/promises";
import { hostname } from "node:os";
import { join } from "node:path";

const STALE_MS = 120_000;
const code = (error: unknown) => (error as NodeJS.ErrnoException)?.code;
const gone = (error: unknown) => code(error) === "ENOENT";
const occupied = (error: unknown) => ["EEXIST", "ENOTEMPTY"].includes(code(error) ?? "");
const host = hostname();

/** One lock directory per operation, shared by extension hosts in the same profile. */
export async function tryAcquireCatalogLock(root: string, identity: string): Promise<(() => Promise<void>) | null> {
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  const lock = join(root, createHash("sha256").update(identity).digest("hex"));
  const ownerFile = join(lock, "owner.json");
  const token = randomUUID();
  const candidate = join(root, `${token}.owner`);
  // Publish the complete owner atomically. If an abandoned empty directory was removed
  // during acquisition, only one contender can publish into its replacement.
  await fs.writeFile(candidate, JSON.stringify({ host, pid: process.pid, token }), { flag: "wx", mode: 0o600 });
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await fs.mkdir(lock, { mode: 0o700 });
        try { await fs.link(candidate, ownerFile); }
        catch (error) { if (gone(error) || occupied(error)) continue; throw error; }
        let released = false;
        return async () => {
          if (released) return;
          released = true;
          await fs.unlink(ownerFile);
          await fs.rmdir(lock).catch(error => { if (!gone(error) && !occupied(error)) throw error; });
        };
      } catch (error) { if (!occupied(error)) throw error; }
      try {
        const owner = JSON.parse(await fs.readFile(ownerFile, "utf8")) as { host?: string; pid?: number; token?: string };
        if (owner.host !== host || !Number.isInteger(owner.pid) || owner.pid! <= 0 || !owner.token || !/^[a-f0-9-]{36}$/.test(owner.token)) return null;
        try { process.kill(owner.pid!, 0); }
        catch (error) {
          if (code(error) === "EPERM") return null;
          if (code(error) !== "ESRCH") throw error;
          // Keep the nonempty tombstone so racing stale observers cannot rename a new live lock.
          await fs.rename(lock, `${lock}.dead-${owner.token}`);
          continue;
        }
        return null;
      } catch (error) {
        if (occupied(error)) continue;
        if (!gone(error)) throw error;
        // A host can die between mkdir and publishing its owner. Only remove an empty,
        // old directory; rmdir cannot take a lock whose owner has been published.
        try {
          if (Date.now() - (await fs.stat(lock)).mtimeMs < STALE_MS) return null;
          await fs.rmdir(lock);
        } catch (cleanupError) { if (!gone(cleanupError) && !occupied(cleanupError)) throw cleanupError; }
      }
    }
    return null;
  } finally { await fs.unlink(candidate); }
}

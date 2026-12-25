/**
 * Credential storage: the durable local session lives in VS Code
 * SecretStorage (global across windows). The rest of the host code talks to
 * the CredentialStore interface only.
 */

import type * as vscode from "vscode";
import { parseDeviceKey } from "./deviceKey.js";
import type { PairedSession } from "./pairing.js";

export interface CredentialStore {
  get(): Promise<PairedSession | null>;
  save(session: PairedSession): Promise<void>;
  clear(): Promise<void>;
}

const KEY = "t3-vscode.session.v1";
/** Key-bound sessions have their own entry: an older extension window would send their token as a bearer token. */
const KEY_BOUND = "t3-vscode.session.keyBound.v1";

export class SecretCredentialStore implements CredentialStore {
  private readonly secrets: vscode.SecretStorage;

  private readonly log: vscode.LogOutputChannel | undefined;

  constructor(secrets: vscode.SecretStorage, log?: vscode.LogOutputChannel) {
    this.log = log;
    this.secrets = secrets;
  }

  async get(): Promise<PairedSession | null> {
    return await this.read(KEY_BOUND) ?? await this.read(KEY);
  }

  private async read(entry: string): Promise<PairedSession | null> {
    const raw = await this.secrets.get(entry);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as PairedSession;
      if (typeof parsed.accessToken !== "string" || typeof parsed.origin !== "string") return null;
      if (entry === KEY_BOUND) {
        // Its token is short-lived and renews, so only the server knows when the session ended.
        const dpopKey = parseDeviceKey(parsed.dpopKey);
        return dpopKey ? { ...parsed, dpopKey } : null;
      }
      if (typeof parsed.expiresAt === "number" && parsed.expiresAt < Date.now() + 60_000) {
        this.log?.warn("Local pairing expired or about to expire");
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  async save(session: PairedSession): Promise<void> {
    const [entry, other] = session.dpopKey ? [KEY_BOUND, KEY] : [KEY, KEY_BOUND];
    await this.secrets.store(entry, JSON.stringify(session));
    // One sign-in at a time: a left-over key-bound one would be read first and pair again on every reload.
    await this.secrets.delete(other);
  }

  async clear(): Promise<void> {
    await this.secrets.delete(KEY_BOUND);
    await this.secrets.delete(KEY);
  }
}

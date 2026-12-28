/** Keeps one message box the same as on the person's other computers. After T3 Code's `unsentSync.ts`; the box itself is in the webview, which takes a text with `offer`. */
import type { SessionUnsent } from "@t3tools/contracts/sessionDrafts";
import { nextUnsentStep, type OtherUnsent, type SyncedUnsent, type UnsentOffer } from "../shared/unsentText.js";

export const SAVE_AFTER_MS = 1_000, RETRY_AFTER_MS = 30_000, MAX_RETRIES = 5;
const NOTHING: SyncedUnsent = { revision: 0, content: "" };

export interface UnsentBox {
  readonly writer: string;
  /** The name of what it holds. */
  readonly content: () => string;
  readonly synced: () => SyncedUnsent | undefined;
  readonly note: (synced: SyncedUnsent | undefined) => void;
  /** It has a key or a file that only this computer has yet. */
  readonly isUnfinished: () => boolean;
  /** Its message is on its way to the agent. */
  readonly isBeingSent: () => boolean;
}
export type SaveResult = { readonly saved: SessionUnsent; readonly files: SyncedUnsent["files"] } | "changed" | "failed" | "held";
export interface UnsentServer {
  /** Saves what the box holds now. "changed" when the server has another revision, "held" when it must stay here. `uploadsAgain`: not under the names the server gave its files. */
  readonly save: (revision: number, uploadsAgain: boolean) => Promise<SaveResult>;
  /** The server's text, and whether it is the very words of this box. */
  readonly open: () => Promise<{ readonly revision: number; readonly same: boolean; readonly content: OtherUnsent }>;
}
export type UnsentSync = ReturnType<typeof createUnsentSync>;

export function createUnsentSync(box: UnsentBox, server: UnsentServer, onOffer: () => void) {
  let remote: SessionUnsent | null | undefined, timer: ReturnType<typeof setTimeout> | undefined, work: Promise<void> | undefined;
  let shown = false, missed = false, uploadsAgain = false, retries = 0, compared = 0, last = "", content: OtherUnsent | null = null;
  let offer: UnsentOffer | null = null;
  const synced = () => box.synced() ?? NOTHING, state = () => JSON.stringify([box.content(), box.isUnfinished(), box.isBeingSent()]);
  const next = () => {
    if (remote === undefined || box.isBeingSent()) return "none";
    const step = nextUnsentStep({ synced: synced(), box: box.content(), remote, writer: box.writer });
    // A key that is not stored yet is the person's own, though the text does not name it.
    return step === "take" && box.isUnfinished() ? "offer" : step;
  };
  const publish = (step: ReturnType<typeof next>) => {
    const now: UnsentOffer | null = shown && remote && (step === "take" || step === "empty" && !box.isUnfinished() || step === "offer" && (compared === remote.revision || box.isUnfinished())) ? { step, revision: remote.revision, since: remote.updatedAt, ...(step === "offer" && content && compared === remote.revision ? { readable: true } : {}) } : null;
    if (now?.step === offer?.step && now?.revision === offer?.revision && now?.readable === offer?.readable) return;
    offer = now; onOffer();
  };
  const later = (delay = SAVE_AFTER_MS) => { clearTimeout(timer); timer = setTimeout(() => { timer = undefined; sync(true); }, delay); };
  const save = async (): Promise<boolean> => {
    const at = synced(), content = box.content();
    if (box.isUnfinished()) return true;
    box.note({ ...at, sending: true });
    const result = await server.save(remote?.writer === box.writer ? Math.max(remote.revision, at.revision) : at.revision, uploadsAgain).catch((): SaveResult => "failed");
    if (typeof result !== "string") {
      uploadsAgain = false; box.note({ revision: result.saved.revision, content, ...(result.files ? { files: result.files } : {}) }); return true;
    }
    if (result === "held") { box.note(at); return true; }
    uploadsAgain = !!at.files;
    if (result === "changed") {
      box.note(at);
      // A server that lost its records, or got them back from an older copy, starts over.
      if ((remote?.revision ?? 0) < at.revision) box.note(NOTHING);
    }
    return false;
  };
  /** `again`: also what could not be fetched before. */
  function sync(again = false): void {
    if (work) { missed = true; return; }
    clearTimeout(timer); timer = undefined;
    const step = next();
    if (step === "adopt") { box.note({ revision: remote!.revision, content: "" }); publish("none"); if (next() === "save") later(); return; }
    publish(step);
    const compare = shown && step === "offer" && (compared !== remote!.revision || again && content === null) && !box.isUnfinished();
    if (step !== "save" && !compare) {
      if (shown && step === "offer" && content === null && !box.isUnfinished() && retries < MAX_RETRIES) { retries += 1; later(RETRY_AFTER_MS); }
      return;
    }
    work = (async () => {
      let done = true; const held = box.content();
      if (compare) {
        const opened = await server.open().catch(() => ({ revision: remote?.revision ?? 0, same: false, content: null })), { revision } = opened; compared = revision; ({ content } = opened);
        if (opened.same && box.content() === held) box.note({ revision, content: held });
        missed = true;
      } else done = await save();
      work = undefined;
      const more = missed; missed = false;
      if (more && (shown || done)) sync();
      else if (!done && shown && retries < MAX_RETRIES) { retries += 1; later(RETRY_AFTER_MS); }
    })();
  }
  return {
    offer: (): UnsentOffer | null => offer,
    /** The words of the text it asks about. */
    other: (): OtherUnsent | null => offer?.readable ? content : null,
    /** Its tab is there, and this is the server's side, as the live list tells it. */
    show: (unsent: SessionUnsent | null): void => {
      if (shown && remote !== undefined && remote?.revision === unsent?.revision && remote?.writer === unsent?.writer) return;
      shown = true; remote = unsent;
      // The answer to an own save comes while the person types on; only a pause saves again.
      if (work) missed = true; else if (next() === "save") later(); else sync();
    },
    /** The box, or what is unfinished in it, may have changed. */
    changed: (): void => {
      const now = state(); if (now === last) return;
      last = now; retries = 0;
      if (work) missed = true; else if (next() === "save") { publish("none"); later(); } else sync();
    },
    /** The next save replaces the other computer's text of that revision. False when the person cannot have seen it: another one came, or it could not be fetched yet. */
    keepMine: (revision: number): boolean => { if (remote?.revision !== revision || compared !== revision || content === null) return false; box.note({ revision, content: "" }); compared = 0; sync(); return true; },
    /** The tab goes. What it has goes to the server at once. */
    hide: async (): Promise<void> => {
      if (!shown) return;
      shown = false; clearTimeout(timer); timer = undefined; publish("none"); if (work) missed = true; else sync();
      while (work) await work;
    },
    get isShown() { return shown; },
  };
}

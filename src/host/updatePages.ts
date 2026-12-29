import type { SessionUpdateRow, SessionUpdatesEvent } from "@t3tools/contracts/sessionUpdates";
import type { Subscription } from "./t3Client.js";

type Rows = ReadonlyArray<SessionUpdateRow>;
interface Machine { /** The running subscription; a later one makes its late answers count for nothing. */ run: object | null; stop: Subscription | null; lists: ReadonlyMap<string, Rows> | null }

/** The update pages that agents keep for the sessions of each machine, as its server tells them. */
export class UpdatePages {
  private readonly machines = new Map<string, Machine>();
  private readonly subscribe: (environmentId: string, handler: (event: SessionUpdatesEvent) => void, onFailure: () => void) => Promise<Subscription>;
  private readonly changed: () => void;
  constructor(subscribe: UpdatePages["subscribe"], changed: () => void) { this.subscribe = subscribe; this.changed = changed; }
  /** `connected` machines are followed, `away` ones keep what they told last, all others are forgotten. */
  follow(connected: ReadonlySet<string>, away: ReadonlySet<string>): void {
    for (const [id, machine] of this.machines) if (!connected.has(id)) {
      const { stop } = machine; machine.run = null; machine.stop = null; void stop?.().catch(() => undefined);
      if (!away.has(id)) { this.machines.delete(id); this.changed(); }
    }
    for (const id of connected) {
      const machine: Machine = this.machines.get(id) ?? { run: null, stop: null, lists: null };
      if (!machine.run) { this.machines.set(id, machine); this.start(id, machine); }
    }
  }
  private start(id: string, machine: Machine): void {
    const run = machine.run = {};
    const ended = () => { if (machine.run === run) { machine.run = null; machine.stop = null; } };
    void (async () => this.subscribe(id, (event) => { if (machine.run === run) { machine.lists = applyEvent(machine.lists, event); this.changed(); } }, ended))()
      .then((stop) => { if (machine.run === run) machine.stop = stop; else void stop().catch(() => undefined); }, ended);
  }
  /** Null until the machine has told which pages it keeps. */
  rows(environmentId: string, threadId: string): Rows | null { const lists = this.machines.get(environmentId)?.lists; return lists ? lists.get(threadId) ?? [] : null; }
  *sessions(): Iterable<readonly [environmentId: string, threadId: string, rows: Rows]> { for (const [id, { lists }] of this.machines) for (const [threadId, rows] of lists ?? []) yield [id, threadId, rows]; }
}
function applyEvent(lists: Machine["lists"], event: SessionUpdatesEvent): ReadonlyMap<string, Rows> {
  if (event.type === "snapshot") return new Map(event.sessions.map(({ threadId, pages }) => [threadId, pages]));
  const next = new Map(lists); if (event.pages.length) next.set(event.threadId, event.pages); else next.delete(event.threadId); return next;
}

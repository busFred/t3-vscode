/**
 * Webview-side bridge client (singleton — acquireVsCodeApi may only be called
 * once per session). Mirrors kimi-code/apps/vscode webview-ui bridge service:
 * request/response correlated by id, events dispatched to handlers.
 */

import { Events, Methods, type BridgeEvent, type RpcMethod, type RpcResult } from "../shared/bridge";
import { isWireState, TranscriptDecoder, type WireState } from "../shared/transcriptWire";

const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;

interface VsCodeApi {
  postMessage(message: unknown): void;
  getState<T>(): T;
  setState<T>(state: T): void;
}

declare const acquireVsCodeApi: (() => VsCodeApi) | undefined;

class Bridge {
  private readonly api: VsCodeApi | null =
    typeof acquireVsCodeApi === "function" ? acquireVsCodeApi() : null;

  chatId: string | undefined;
  private requestId = 0;
  private readonly pending = new Map<
    string,
    { resolve: (value: unknown) => void; reject: (error: Error) => void; timeout: ReturnType<typeof setTimeout> }
  >();
  private readonly eventHandlers = new Map<string, Set<(data: unknown) => void>>();
  private readonly transcript = new TranscriptDecoder();
  private resyncing = false;

  constructor() {
    if (typeof window !== "undefined") window.addEventListener("message", this.handleMessage);
  }

  private handleMessage = (event: MessageEvent): void => {
    // VS Code aliases window.parent to window in its injected API, although its
    // outer frame still forwards replies from the same webview origin.
    //
    // The origin check runs for every sender, never only for an identified one. Chromium reports a
    // null `source` when the sending frame was detached before delivery, and skipping the checks in
    // that case let a child graphic post a forged `stateChanged` and remove itself to get it
    // accepted. Graphics and MCP apps are framed without `allow-same-origin`, so their opaque
    // origin fails here whether or not their window survived long enough to be identified.
    if (event.source !== window) {
      if (event.origin === "null" || event.origin !== window.location.origin) return;
      // Child graphics are never bridge senders, including same-origin fixtures.
      if (event.source && [...document.querySelectorAll("iframe")].some((frame) => frame.contentWindow === event.source)) return;
    }
    let msg = event.data as RpcResult & { event?: BridgeEvent; data?: unknown };
    // Decoded on arrival, including late or ignored replies, so the row cache mirrors the host's.
    if (msg && typeof msg === "object") {
      if (isWireState(msg.result)) msg = { ...msg, result: this.decodeState(msg.result) };
      else if (isWireState(msg.data)) msg = { ...msg, data: this.decodeState(msg.data) };
    }
    if (msg && typeof msg === "object" && typeof msg.id === "string" && this.pending.has(msg.id)) {
      const entry = this.pending.get(msg.id)!;
      this.pending.delete(msg.id);
      clearTimeout(entry.timeout);
      if (msg.error !== undefined) entry.reject(new Error(msg.error));
      else entry.resolve(msg.result);
      return;
    }
    if (msg && typeof msg === "object" && typeof msg.event === "string") {
      this.eventHandlers.get(msg.event)?.forEach((handler) => handler(msg.data));
    }
  };

  request<T>(method: RpcMethod, params?: unknown, timeoutMs: number = DEFAULT_TIMEOUT_MS): Promise<T> {
    if (!this.api) {
      return Promise.reject(new Error("Bridge is not running inside a VS Code webview."));
    }
    const id = `${++this.requestId}_${Date.now()}`;
    const api = this.api;
    return new Promise<T>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Request ${method} timed out.`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        timeout,
      });
      api.postMessage({ id, method, params, ...(this.chatId ? { chatId: this.chatId } : {}) });
    });
  }

  private decodeState(wire: WireState) {
    const { state, complete } = this.transcript.decode(wire);
    if (!complete && !this.resyncing) {
      // getState makes the host send every row again.
      this.resyncing = true;
      void this.request(Methods.getState).then((whole) => this.eventHandlers.get(Events.stateChanged)?.forEach((handler) => handler(whole)), () => undefined)
        .finally(() => { this.resyncing = false; });
    }
    return state;
  }

  on(event: BridgeEvent, handler: (data: unknown) => void): () => void {
    let handlers = this.eventHandlers.get(event);
    if (!handlers) {
      handlers = new Set();
      this.eventHandlers.set(event, handlers);
    }
    handlers.add(handler);
    return () => handlers.delete(handler);
  }
  readViewState<T>(): T | undefined { return this.api?.getState<T>(); }
  saveViewState<T>(state: T): void { this.api?.setState(state); }
}

export const bridge = new Bridge();
export { Events, Methods };

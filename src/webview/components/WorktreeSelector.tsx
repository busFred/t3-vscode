import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDownIcon, FolderIcon, GitBranchIcon } from "lucide-react";
import type { HostStateSnapshot } from "../../shared/bridge";
import type { WorktreeChoice } from "../../shared/worktrees";
import { useActions } from "../actions";
import { WorktreePopover } from "./WorktreePopover";
import { WorktreeChoiceFields, validWorktreeChoice, worktreeChoiceLabel } from "./WorktreeChoice";
import { WorktreeInspector } from "./WorktreeInspector";
import { WorktreeSessionBranch } from "./WorktreeSessionBranch";
import { defaultWorktreeBase } from "./WorktreeDefaults";

/** A new chat on a paired machine picks among that machine's checkouts, read from its own repository. */
export function checkoutState(state: HostStateSnapshot): HostStateSnapshot {
  const remote = !state.activeThreadId && state.draft.environmentId ? state.draft.remoteCheckouts : undefined;
  if (!remote) return state;
  const { error: _local, ...base } = state.worktrees ?? { loading: false, settings: [], preparations: [] };
  return { ...state, worktrees: { ...base, loading: remote.loading, items: remote.items, branches: remote.branches, settings: [], preparations: base.preparations ?? [], ...(remote.error ? { error: remote.error } : {}) } };
}
export function composerWorktreeLabel(state: HostStateSnapshot): string {
  const thread = state.threads.find((thread) => thread.id === state.activeThreadId);
  return thread && !thread.canChooseWorkspace ? thread.worktreePath ? state.worktrees?.items.find((item) => item.path === thread.worktreePath)?.branch || "Worktree" : "Root" : worktreeChoiceLabel(state.draft.workspace, checkoutState(state));
}
/** The checkout's own name and its branch apart, for the row below the message box. */
export function composerCheckout(state: HostStateSnapshot): { readonly name: string; readonly branch: string | undefined } {
  const thread = state.threads.find((thread) => thread.id === state.activeThreadId), projectId = thread?.projectId ?? state.draft.projectId;
  if (thread && !thread.canChooseWorkspace || state.remoteSession) {
    const item = state.worktrees?.items.find((item) => item.projectId === projectId && (thread?.worktreePath ? item.path === thread.worktreePath : item.root));
    return { name: thread?.worktreePath ? thread.worktreePath.split(/[\\/]/).filter(Boolean).at(-1) ?? "Worktree" : "Main checkout", branch: item?.branch || thread?.branch || undefined };
  }
  const checkouts = checkoutState(state), choice = state.draft.workspace, items = checkouts.worktrees?.items.filter((item) => item.projectId === projectId);
  if (!choice || choice.type === "root") return { name: "Main checkout", branch: items?.find((item) => item.root)?.branch || undefined };
  if (choice.type === "existing") return { name: choice.path?.split(/[\\/]/).filter(Boolean).at(-1) ?? "Worktree", branch: items?.find((item) => item.path === choice.path)?.branch || choice.branch };
  return { name: worktreeChoiceLabel(choice, checkouts), branch: undefined };
}
export function WorktreeSelector({ state: snapshot, disabled, row = false }: { readonly state: HostStateSnapshot; readonly disabled: boolean; readonly row?: boolean }) {
  const state = checkoutState(snapshot), remote = !!snapshot.draft.environmentId;
  const thread = state.threads.find((thread) => thread.id === state.activeThreadId);
  const projectId = thread?.projectId ?? state.draft.projectId;
  const choosing = !thread || thread.canChooseWorkspace === true;
  const label = composerWorktreeLabel(state);
  const anchor = useRef<HTMLButtonElement>(null); const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false); const [failed, setFailed] = useState(false);
  const [choice, setChoice] = useState<WorktreeChoice>(state.draft.workspace ?? { type: "root" });
  const close = useCallback(() => setOpen(false), []); const run = useActions();
  const choiceKey = JSON.stringify(state.draft.workspace ?? { type: "root" });
  useEffect(() => { setChoice(JSON.parse(choiceKey) as WorktreeChoice); }, [choiceKey]);
  useEffect(() => { if (open && state.phase === "ready") void run("refreshWorktrees", { projectId }); }, [open, projectId, state.phase, run]);
  const item = state.worktrees?.items.find((item) => item.projectId === projectId && (thread?.worktreePath ? item.path === thread.worktreePath : item.root));
  const submit = async () => {
    if (!projectId || busy || !validWorktreeChoice(choice)) return;
    setBusy(true); setFailed(false);
    const ok = await run("configureWorktree", { projectId, choice });
    setBusy(false); if (ok) close(); else setFailed(true);
  };
  if (!projectId || !state.worktrees) return null;
  return <><button type="button" ref={anchor} className={row ? "composer-row-item" : "worktree-control"} title={!choosing ? `Checkout: ${thread?.worktreePath ?? "Root"}. Existing conversations keep their checkout.` : `Checkout for this draft: ${label}`} aria-label={`Worktree: ${label}`} aria-haspopup="dialog" aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}>{row ? <FolderIcon size={12} /> : <GitBranchIcon size={12} />}<span>{row ? composerCheckout(snapshot).name : label}</span><ChevronDownIcon size={11} /></button>
    {open && anchor.current ? <WorktreePopover anchor={anchor.current} title={!choosing ? "Session checkout" : "Choose checkout"} onClose={close}>
      {!choosing ? <><div className="task-editor-fields"><p className="task-context">This session stays bound to its checkout folder. Start a new chat to choose another checkout.</p>{thread && item && !item.root ? <WorktreeSessionBranch state={state} thread={thread} item={item} /> : null}{item ? <WorktreeInspector state={state} item={item} /> : <p className="task-context">{thread?.worktreePath ?? state.projects.find((item) => item.id === projectId)?.workspaceRoot}</p>}</div><footer><button type="button" onClick={close}>Close</button><button type="button" className="primary" disabled={busy || state.phase !== "ready"} onClick={() => { setBusy(true); void run("newWorktreeChat", { projectId, choice: { type: "new", baseRef: defaultWorktreeBase(state, projectId) } }).then((ok) => { if (ok) close(); }).finally(() => setBusy(false)); }}>New worktree chat</button></footer></>
        : <><div className="task-editor-fields">{state.worktrees?.error ? <p className="task-status" role="alert">{state.worktrees.error}</p> : null}{state.phase !== "ready" ? <p className="task-status" role="status">Connect to T3 to choose a checkout.</p> : null}<WorktreeChoiceFields state={state} projectId={projectId} choice={choice} onChange={setChoice} disabled={busy} remote={remote} />{failed ? <p className="task-status" role="alert">Could not save the checkout. Your choices are kept.</p> : null}</div><footer><button type="button" disabled={busy} onClick={close}>Cancel</button><button type="button" className="primary" disabled={busy || state.phase !== "ready" || !validWorktreeChoice(choice)} onClick={() => { void submit(); }}>{busy ? "Saving…" : "Use checkout"}</button></footer></>}
    </WorktreePopover> : null}</>;
}

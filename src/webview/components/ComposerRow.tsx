import type { ReactNode } from "react";
import { FolderIcon, GitBranchIcon } from "lucide-react";
import type { HostStateSnapshot } from "../../shared/bridge";
import { MachineChip } from "./MachineChip";
import { composerCheckout, WorktreeSelector } from "./WorktreeSelector";

/** Below the message box, as in T3 Code: where the conversation runs, its checkout and its branch. */
export function ComposerRow({ state, disabled, locked, children }: { readonly state: HostStateSnapshot; readonly disabled: boolean; /** The provider controls this conversation. */ readonly locked: boolean; readonly children?: ReactNode }) {
  const thread = state.threads.find((item) => item.id === state.activeThreadId), hasProject = !!(thread?.projectId ?? state.draft.projectId) && !!state.worktrees;
  const { name, branch } = composerCheckout(state);
  return <div className="composer-row" role="group" aria-label="Where this conversation runs"><MachineChip state={state} disabled={disabled} row />
    {hasProject ? <><i aria-hidden="true" />{state.remoteSession ? <span className="composer-row-item" title={thread?.worktreePath ?? name}><FolderIcon size={12} /><span>{name}</span></span> : <WorktreeSelector state={state} disabled={disabled || locked} row />}
      {branch ? <span className="composer-row-item composer-row-branch" title={`Branch: ${branch}`}><GitBranchIcon size={12} /><span>{branch}</span></span> : null}</> : null}
    {children ? <div className="composer-row-end">{children}</div> : null}</div>;
}

import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { CheckIcon, ChevronDownIcon, LockIcon, PenLineIcon, ShieldCheckIcon, ShieldOffIcon, type LucideIcon } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { RowMenu } from "./RowMenu";

/** Names, words and icons as in T3 Code. */
export const permissionModes: Record<RuntimeMode, { readonly label: string; readonly about: string; readonly icon: LucideIcon }> = {
  "approval-required": { label: "Supervised", about: "Ask before commands and file changes.", icon: LockIcon },
  "auto-accept-edits": { label: "Auto-accept edits", about: "Auto-approve edits, ask before other actions.", icon: PenLineIcon },
  auto: { label: "Auto", about: "Supported providers approve routine actions; others still ask.", icon: ShieldCheckIcon },
  "full-access": { label: "Full access", about: "Allow commands and edits without prompts.", icon: ShieldOffIcon },
};

/** What the agent may do without asking, always in sight beside the model and looking like it. A narrow box shows its icon only. */
export function PermissionPicker({ mode, modes, denial, narrow, disabled, onPick }: { readonly mode: RuntimeMode; readonly modes: ReadonlyArray<RuntimeMode>; readonly denial: (mode: RuntimeMode) => string | undefined; readonly narrow: boolean; readonly disabled: boolean; readonly onPick: (mode: RuntimeMode) => void }) {
  const button = useRef<HTMLButtonElement>(null), [at, setAt] = useState<{ x: number; y: number } | null>(null), close = useCallback(() => setAt(null), []);
  const { label, about, icon: Icon } = permissionModes[mode];
  return <>
    <button ref={button} type="button" className="model-trigger permission-trigger" aria-label={`Permissions: ${label}`} title={`Permissions: ${label}. ${about}`} aria-haspopup="menu" aria-expanded={!!at} disabled={disabled}
      onClick={() => { const box = button.current!.getBoundingClientRect(); setAt({ x: box.left, y: box.top - 4 }); }}>{narrow ? <Icon size={14} aria-hidden="true" /> : <><span>{label}</span><ChevronDownIcon size={12} aria-hidden="true" /></>}</button>
    {at ? <RowMenu label="Permissions" anchor={button} x={at.x} y={at.y} above onClose={close} items={modes.map((entry) => ({ label: permissionModes[entry].label, about: permissionModes[entry].about, icon: <span className="menu-check">{entry === mode ? <CheckIcon size={13} /> : null}</span>, checked: entry === mode, disabled: !!denial(entry), title: denial(entry), run: () => { if (entry !== mode) onPick(entry); } }))} /> : null}
  </>;
}

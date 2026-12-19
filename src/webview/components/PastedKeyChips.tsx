import { secretRequestPrivacyNote } from "@t3tools/client-runtime/secret-request";
import { ChevronDownIcon, EyeIcon, EyeOffIcon, KeyRoundIcon, TriangleAlertIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { duplicateKeyIds, keyRenameAllowed, type PastedKey } from "../../shared/pastedKeys";

interface Props {
  readonly keys: ReadonlyArray<PastedKey>;
  readonly savedNames: ReadonlyArray<string>;
  readonly busy: boolean;
  readonly canSecure: boolean;
  readonly onSecure: () => void;
  readonly onRemove: (id: number) => void;
  readonly onPlain: (id: number) => void;
  readonly onRename: (id: number, name: string) => void;
  readonly onReplace: (id: number) => void;
}

/** T3 Code 0.1.17's pasted key chips: review each detected key, then secure them all together. */
export function PastedKeyChips(props: Props) {
  const [open, setOpen] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const duplicates = duplicateKeyIds(props.keys, props.savedNames);
  useEffect(() => {
    if (open === null) return;
    const dismiss = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(null); };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  const openKey = props.keys.find((key) => key.id === open);
  return <div ref={root} className="pasted-keys" role="group" aria-label="Pasted API keys">
    {props.keys.map((key) => {
      const Icon = duplicates.has(key.id) ? TriangleAlertIcon : KeyRoundIcon;
      return <button key={key.id} type="button" className={`composer-chip pasted-key${duplicates.has(key.id) ? " duplicate" : ""}`} disabled={props.busy}
        aria-expanded={open === key.id} aria-haspopup="dialog" onClick={() => setOpen(open === key.id ? null : key.id)}>
        <Icon size={12} aria-hidden="true" /><span className="attachment-name">{key.name}</span><ChevronDownIcon size={12} aria-hidden="true" />
      </button>;
    })}
    <button type="button" className="btn primary pasted-keys-secure" disabled={props.busy || !props.canSecure || duplicates.size > 0} onClick={props.onSecure}>
      {props.keys.length === 1 ? "Secure key" : `Secure all (${props.keys.length})`}
    </button>
    {openKey ? <KeyDetails key={openKey.id} {...props} item={openKey} duplicate={duplicates.has(openKey.id)} onClose={() => setOpen(null)} /> : null}
  </div>;
}

function KeyDetails(props: Props & { readonly item: PastedKey; readonly duplicate: boolean; readonly onClose: () => void }) {
  const { item, busy } = props;
  const [revealed, setRevealed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [name, setName] = useState(item.name);
  const canRename = keyRenameAllowed(name, item, props.keys, props.savedNames);
  const close = (event: React.KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); props.onClose(); } };
  if (confirming) return <div className="pasted-key-details" role="dialog" aria-label={item.name} onKeyDown={close}>
    <p>The full key will appear in your draft and chat history if you send it.</p>
    <div className="pasted-key-actions"><button type="button" className="btn" onClick={() => setConfirming(false)}>Cancel</button>
      <button type="button" className="btn danger" disabled={busy} onClick={() => props.onPlain(item.id)}>Paste as is</button></div>
  </div>;
  return <div className="pasted-key-details" role="dialog" aria-label={item.name} onKeyDown={close}>
    <div className="pasted-key-name">
      <input aria-label="Key name" autoComplete="off" spellCheck={false} value={name} disabled={busy} onChange={(event) => setName(event.currentTarget.value)}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); if (canRename) props.onRename(item.id, name); } }} />
      {name !== item.name ? <button type="button" className="btn" disabled={!canRename || busy} onClick={() => props.onRename(item.id, name)}>Rename</button> : null}
    </div>
    <div className="pasted-key-value">
      <code data-broadcast-private={revealed || undefined}>{revealed ? item.value : `•••• •••• ${item.value.slice(-4)}`}</code>
      <button type="button" className="icon-button" aria-label={`Show ${item.name}`} aria-pressed={revealed} onClick={() => setRevealed(!revealed)}>{revealed ? <EyeOffIcon size={12} /> : <EyeIcon size={12} />}</button>
    </div>
    {props.duplicate ? <div className="pasted-key-duplicate">Duplicate key name<button type="button" className="btn" disabled={busy} onClick={() => props.onReplace(item.id)}>Replace existing</button></div> : null}
    <p className="subtle">{secretRequestPrivacyNote({ delivery: "file" })}</p>
    <div className="pasted-key-actions">
      <button type="button" className="btn danger-text" disabled={busy} onClick={() => props.onRemove(item.id)}>Remove</button>
      <button type="button" className="btn" disabled={busy} onClick={() => setConfirming(true)}>Paste as is</button>
    </div>
  </div>;
}

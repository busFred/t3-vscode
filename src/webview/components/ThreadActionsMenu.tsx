import { ThreadTag } from "@t3tools/contracts/threadTags";
import * as Schema from "effect/Schema";
import { GuestShareDialog } from "./GuestShareControls";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlarmClockIcon, ArchiveIcon, ArrowDownIcon, ArrowRightLeftIcon, ArrowUpIcon, CheckIcon, ChevronRightIcon, CopyIcon, CopyPlusIcon, FolderGit2Icon, FolderMinusIcon, GitForkIcon, LinkIcon, MessagesSquareIcon, MailIcon, PencilIcon, PinIcon, RotateCcwIcon, TimerIcon, Trash2Icon, WandSparklesIcon } from "lucide-react";
import { resolveSnoozePresets } from "@t3tools/client-runtime/state/thread-settled";
import type { ThreadSummary } from "../../shared/bridge";
import { useActions } from "../actions";
import { bridge } from "../bridge-client";
import { useTimeFormat } from "../timeFormat";
import { sideChatBlockMessage } from "../../shared/sideChats";

type MenuItem =
  | { readonly kind: "action"; readonly key: string; readonly label: string; readonly icon?: ReactNode; readonly run: () => void; readonly disabled?: boolean; readonly title?: string | undefined; readonly danger?: boolean; readonly checked?: boolean; readonly detail?: string }
  | { readonly kind: "submenu"; readonly key: string; readonly label: string; readonly icon: ReactNode; readonly items: ReadonlyArray<MenuItem>; readonly disabled?: boolean; readonly title?: string | undefined }
  | { readonly kind: "separator"; readonly key: string };

const ICON = 14;
/** Room the menu keeps free on one side; the Snooze submenu is about 150px wide. */
const SUBMENU_ROOM = 160;
/** Enabled items of one menu level, not of the submenus inside it. */
const levelButtons = (menu: HTMLElement | null) => [...(menu?.querySelectorAll<HTMLButtonElement>(":scope > .menu-entry > button:not(:disabled)") ?? [])];

/** The same actions are available from a history row and an editor header. */
export function ThreadActionsMenu({ thread, workspaceRoot, position, onClose, pinMoves, onMovePin }: { readonly pinMoves?: { readonly up: boolean; readonly down: boolean }; readonly onMovePin?: (step: -1 | 1) => void; readonly thread: ThreadSummary; readonly workspaceRoot?: string | undefined; readonly position: { x: number; y: number; readonly alignRight?: boolean }; readonly onClose: () => void }) {
  const [tagEditing, setTagEditing] = useState(false);
  const [tagText, setTagText] = useState("");
  const [tagError, setTagError] = useState("");
  const [sharing, setSharing] = useState(false);
  const menu = useRef<HTMLDivElement>(null), submenu = useRef<HTMLDivElement>(null);
  const [location, setLocation] = useState(position);
  const [open, setOpen] = useState<{ key: string; anchor: HTMLElement; focus: boolean } | null>(null);
  /** Floating submenus never change the parent menu layout. */
  const [subLocation, setSubLocation] = useState<{ x: number; y: number; maxWidth?: number } | null>(null);
  const run = useActions(), timeOptions = useTimeFormat();
  useLayoutEffect(() => {
    const previous = document.activeElement;
    const element = menu.current;
    if (!element) return;
    element.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    return () => { if ((document.activeElement === document.body || element.contains(document.activeElement) || submenu.current?.contains(document.activeElement)) && previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, [position]);
  // A header button anchors the menu's right edge under itself; a pointer anchors its left edge.
  // Submenus float beside the menu, so in a narrow view the menu shifts until one side has room.
  useLayoutEffect(() => {
    const box = menu.current?.getBoundingClientRect();
    if (!box) return;
    const edge = innerWidth - box.width - 6, room = Math.min(SUBMENU_ROOM, (innerWidth - 12) / 2);
    let x = Math.max(6, Math.min(position.alignRight ? position.x - box.width : position.x, edge));
    if (x - 5 < room && edge - x + 1 < room) { const left = room + 5, right = edge + 1 - room; x = Math.max(6, Math.min(edge, Math.abs(left - x) <= Math.abs(right - x) ? left : right)); }
    setLocation({ x, y: Math.max(6, Math.min(position.y, innerHeight - box.height - 6)) });
  }, [position]);
  // A submenu opens beside the menu, never over it: wider than either side, it wraps on the roomier one.
  useLayoutEffect(() => {
    if (!open) { setSubLocation(null); return; }
    const element = submenu.current;
    if (!element || subLocation) return;
    const anchor = open.anchor.getBoundingClientRect(), natural = element.getBoundingClientRect().width;
    const parent = menu.current!.getBoundingClientRect();
    const rightRoom = innerWidth - 5 - parent.right, leftRoom = parent.left - 5;
    const onRight = natural <= rightRoom || (natural > leftRoom && rightRoom >= leftRoom);
    const room = Math.floor(onRight ? rightRoom : leftRoom);
    const maxWidth = natural > room ? room : undefined;
    if (maxWidth !== undefined) Object.assign(element.style, { minWidth: "0", maxWidth: `${maxWidth}px` });
    const box = element.getBoundingClientRect();
    setSubLocation({ x: onRight ? parent.right - 1 : parent.left - box.width + 1, y: Math.max(6, Math.min(anchor.top - 4, innerHeight - box.height - 6)), ...(maxWidth !== undefined ? { maxWidth } : {}) });
  }, [open, subLocation]);
  // A hidden submenu cannot take focus, so keyboard opening focuses it once it is placed.
  useLayoutEffect(() => {
    if (open?.focus && subLocation) submenu.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [open, subLocation]);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => { if (!(event.target as Element).closest(".guest-share-dialog, .thread-tag-dialog") && !menu.current?.contains(event.target as Node) && !submenu.current?.contains(event.target as Node)) onClose(); };
    const close = () => onClose();
    document.addEventListener("pointerdown", dismiss); window.addEventListener("resize", close);
    return () => { document.removeEventListener("pointerdown", dismiss); window.removeEventListener("resize", close); };
  }, [onClose]);

  const choose = (action: string, value?: string) => { onClose(); void run("threadAction", { threadId: thread.id, action, ...(value === undefined ? {} : { value }) }); };
  const copy = (text: string) => { onClose(); void run("copyText", { text }); };
  const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", ...timeOptions });
  const snoozeItems: MenuItem[] = [...resolveSnoozePresets(new Date()).map((preset): MenuItem => ({ kind: "action", key: preset.id, label: preset.label,
    detail: preset.id === "next-week" ? `${new Date(preset.snoozedUntil).toLocaleDateString(undefined, { weekday: "short" })} ${time(preset.snoozedUntil)}` : time(preset.snoozedUntil), run: () => choose("snooze", preset.snoozedUntil) })),
    { kind: "separator", key: "custom-separator" }, { kind: "action", key: "custom", label: "Custom…", run: () => choose("snooze") }];
  const copyItems: MenuItem[] = [
    ...(thread.worktreePath ?? workspaceRoot ? [{ kind: "action" as const, key: "path", label: "Path", run: () => copy((thread.worktreePath ?? workspaceRoot)!) }] : []),
    ...(thread.branch ? [{ kind: "action" as const, key: "branch", label: "Branch", run: () => copy(thread.branch!) }] : []),
    { kind: "action", key: "id", label: "Thread ID", run: () => copy(thread.id) },
  ];
  const items: MenuItem[] = [
    { kind: "action", key: "pin", label: `${thread.pinned ? "Unpin" : "Pin"} thread`, icon: <PinIcon size={ICON} />, run: () => choose(thread.pinned ? "unpin" : "pin") },
    ...(pinMoves && onMovePin ? [
      { kind: "action" as const, key: "pin-up", label: "Move up", icon: <ArrowUpIcon size={ICON} />, disabled: !pinMoves.up, run: () => { onClose(); onMovePin(-1); } },
      { kind: "action" as const, key: "pin-down", label: "Move down", icon: <ArrowDownIcon size={ICON} />, disabled: !pinMoves.down, run: () => { onClose(); onMovePin(1); } },
    ] : []),
    ...(!thread.archived ? [{ kind: "action" as const, key: "settle", label: `${thread.settled ? "Un-settle" : "Settle"} thread`, icon: thread.settled ? <RotateCcwIcon size={ICON} /> : <CheckIcon size={ICON} />, disabled: !thread.settled && Boolean(thread.activeRunId), run: () => choose(thread.settled ? "unsettle" : "settle") }] : []),
    ...(thread.canSnooze === undefined || thread.archived || thread.settled ? []
      : thread.snoozedUntil ? [{ kind: "action" as const, key: "wake", label: "Wake thread", icon: <AlarmClockIcon size={ICON} />, run: () => choose("unsnooze") }]
      : [{ kind: "submenu" as const, key: "snooze", label: "Snooze", icon: <AlarmClockIcon size={ICON} />, disabled: !thread.canSnooze, title: thread.canSnooze ? undefined : "This thread is waiting for you", items: snoozeItems }]),
    { kind: "submenu", key: "tags", label: "Tags", icon: <PencilIcon size={ICON} />, items: [
      { kind: "action", key: "add-tag", label: "Add tag…", run: () => { setOpen(null); setTagEditing(true); } },
      ...(thread.tags ?? []).flatMap((tag): MenuItem[] => [
        { kind: "action", key: `remove:${tag}`, label: `Remove ${tag}`, run: () => choose("tag-remove", tag) },
        { kind: "action", key: `hide:${tag}`, label: `${thread.hiddenThreadTags?.includes(tag) ? "Show" : "Hide"} threads tagged ${tag}`, run: () => choose(thread.hiddenThreadTags?.includes(tag) ? "show-tag" : "hide-tag", tag) },
      ]),
    ] },
    ...(thread.section?.name ? [{ kind: "action" as const, key: "leave-section", label: "Remove from section", icon: <FolderMinusIcon size={ICON} />, title: `Takes it out of ${thread.section.name}`, run: () => choose("leave-section") }] : []),
    { kind: "separator", key: "edit-separator" },
    { kind: "action", key: "rename", label: "Rename thread", icon: <PencilIcon size={ICON} />, run: () => choose("rename") },
    ...(thread.canRegenerateTitle ? [{ kind: "action" as const, key: "title", label: thread.titleRegenerating ? "Stop regenerating title" : "Regenerate title", icon: <WandSparklesIcon size={ICON} />, run: () => choose(thread.titleRegenerating ? "stop-title-regeneration" : "regenerate-title") }] : []),
    ...(!thread.providerNativeSubagent ? [{ kind: "action" as const, key: "duplicate", label: "Duplicate thread", icon: <CopyPlusIcon size={ICON} />, disabled: Boolean(thread.activeRunId), title: thread.activeRunId ? "Wait for the current response to finish" : undefined, run: () => choose("duplicate") }] : []),
    ...(!thread.archived ? [{ kind: "action" as const, key: "start-side-chat",
      label: "Start side chat", icon: <MessagesSquareIcon size={ICON} />, disabled: !!thread.sideChatBlock,
      title: sideChatBlockMessage(thread.sideChatBlock) ?? "Ask a side question while this thread keeps working.", run: () => choose("start-side-chat") }] : []),
    ...(thread.canTurnIntoSession ? [{ kind: "action" as const, key: "turn-into-session", label: "Turn into a session", icon: <GitForkIcon size={ICON} />, run: () => choose("turn-into-session") }] : []),
    ...(thread.canMarkUnread ? [{ kind: "action" as const, key: "unread", label: "Mark unread", icon: <MailIcon size={ICON} />, run: () => choose("mark-unread") }] : []),
    ...(thread.autoSettle !== undefined ? [{ kind: "submenu" as const, key: "auto-settle", label: "Auto-settle", icon: <TimerIcon size={ICON} />, items: [
      { kind: "action" as const, key: "on", label: "Enabled", checked: thread.autoSettle, run: () => choose("auto-settle-on") },
      { kind: "action" as const, key: "off", label: "Disabled", checked: !thread.autoSettle, run: () => choose("auto-settle-off") },
    ] }] : []),
    // T3 0.1.17: a No project chat moves with its folder to a linked machine.
    ...(thread.canMoveToMachine ? [{ kind: "action" as const, key: "move-to-machine", label: "Continue on another machine…", icon: <ArrowRightLeftIcon size={ICON} />, disabled: Boolean(thread.activeRunId || thread.moveToMachineBlock), title: thread.moveToMachineBlock ?? (thread.activeRunId ? "Wait for the current response to finish" : undefined), run: () => choose("move-to-machine") }] : []),
    ...(thread.folderMove ? [{ kind: "action" as const, key: "move-folder", label: thread.folderMove.to === "worktree" ? "Move to a new worktree…" : "Move back to the project folder", icon: <FolderGit2Icon size={ICON} />,
      disabled: thread.folderMove.blocked !== undefined, title: thread.folderMove.blocked, run: () => choose(thread.folderMove!.to === "worktree" ? "move-to-worktree" : "move-to-project") }] : []),
    { kind: "action", key: "guest-share", label: "Share with guest", disabled: !!thread.guestSharingDisabledReason, title: thread.guestSharingDisabledReason, run: () => setSharing(true) },
    ...(thread.guestShare ? [{ kind: "action" as const, key: "stop-sharing", label: "Stop sharing", run: () => choose("stop-sharing") }] : []),
    { kind: "separator", key: "copy-separator" },
    // T3 0.1.7: a link that opens the conversation from outside T3 Code. The host resolves the
    // environment, which a local conversation's summary does not carry.
    { kind: "action", key: "copy-link", label: "Copy link", icon: <LinkIcon size={ICON} />, run: () => { onClose(); void bridge.request<unknown>("threadLink", { threadId: thread.id }).then((link) => { if (typeof link === "string") void run("copyText", { text: link }); }, () => undefined); } },
    { kind: "submenu", key: "copy", label: "Copy other", icon: <CopyIcon size={ICON} />, items: copyItems },
    { kind: "separator", key: "archive-separator" },
    { kind: "action", key: "archive", label: `${thread.archived ? "Restore" : "Archive"} thread`, icon: <ArchiveIcon size={ICON} />, disabled: !thread.archived && Boolean(thread.activeRunId), run: () => choose(thread.archived ? "unarchive" : "archive") },
    { kind: "action", key: "delete", label: "Delete thread", icon: <Trash2Icon size={ICON} />, danger: true, run: () => choose("delete") },
  ];
  // Measure each submenu independently.
  const openSubmenu = (key: string, anchor: HTMLElement, focus: boolean) => {
    if (open?.key === key && open.focus === focus) return;
    setOpen({ key, anchor, focus }); setSubLocation(null);
  };
  const openItem = open ? items.find((item) => item.kind === "submenu" && item.key === open.key) : undefined;

  const navigate = (event: KeyboardEvent<HTMLDivElement>, level: HTMLElement | null, nested: boolean) => {
    if (event.key === "Escape" || (nested && event.key === "ArrowLeft")) {
      event.preventDefault(); event.stopPropagation();
      if (nested && open) { const anchor = open.anchor; setOpen(null); anchor.focus(); } else onClose();
      return;
    }
    const buttons = levelButtons(level);
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "ArrowDown" ? (index + 1) % buttons.length : event.key === "ArrowUp" ? (index - 1 + buttons.length) % buttons.length : event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : null;
    if (next !== null) { event.preventDefault(); event.stopPropagation(); buttons[next]?.focus(); }
  };
  const entry = (item: MenuItem, nested: boolean) => {
    if (item.kind === "separator") return <hr key={item.key} />;
    if (item.kind === "submenu") return <div className="menu-entry" key={item.key} onPointerEnter={(event) => { if (!item.disabled) openSubmenu(item.key, event.currentTarget.firstElementChild as HTMLElement, false); }}>
      <button role="menuitem" aria-haspopup="menu" aria-expanded={open?.key === item.key} disabled={item.disabled} title={item.title}
        onClick={(event) => openSubmenu(item.key, event.currentTarget, true)}
        onKeyDown={(event) => { if (event.key === "ArrowRight" || event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); openSubmenu(item.key, event.currentTarget, true); } }}>
        {item.icon}{item.label}<ChevronRightIcon className="menu-chevron" size={13} />
      </button>
    </div>;
    return <div className="menu-entry" key={item.key} onPointerEnter={nested ? undefined : () => setOpen(null)}>
      <button role={item.checked === undefined ? "menuitem" : "menuitemradio"} aria-checked={item.checked} className={item.danger ? "danger" : undefined} disabled={item.disabled} title={item.title} onClick={item.run}>
        {item.checked !== undefined ? <span className="menu-check">{item.checked ? <CheckIcon size={13} /> : null}</span> : item.icon}{item.label}{item.detail ? <span className="menu-detail">{item.detail}</span> : null}
      </button>
    </div>;
  };
  return createPortal(<>
    {tagEditing ? <div className="thread-tag-dialog" role="dialog" aria-modal="true" aria-label="Add thread tag" onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); onClose(); } }}><form onSubmit={(event) => {
      event.preventDefault();
      try { const tag = Schema.decodeUnknownSync(ThreadTag)(tagText); choose("tag-add", tag); }
      catch { setTagError("Enter a tag of 1–64 characters, without control characters."); }
    }}><label>Tag<input autoFocus aria-label="Thread tag" value={tagText} onChange={(event) => setTagText(event.target.value)} /></label>{tagError ? <p role="alert">{tagError}</p> : null}<button type="button" onClick={onClose}>Cancel</button><button type="submit">Add tag</button></form></div> : null}
    {sharing ? <GuestShareDialog thread={thread} onClose={onClose} /> : null}
    <div ref={menu} className="thread-actions-popup thread-actions-root" role="menu" aria-label={`Actions for ${thread.title}`} style={{ left: location.x, top: location.y }} onKeyDown={(event) => navigate(event, menu.current, false)}>
      {items.map((item) => entry(item, false))}
    </div>
    {openItem?.kind === "submenu" ? <div ref={submenu} className="thread-actions-popup thread-actions-submenu" data-fitted={subLocation?.maxWidth !== undefined || undefined} role="menu" aria-label={openItem.label}
      style={typeof subLocation === "object" && subLocation ? { left: subLocation.x, top: subLocation.y, ...(subLocation.maxWidth !== undefined ? { minWidth: 0, maxWidth: subLocation.maxWidth } : {}) } : { left: 0, top: 0, visibility: "hidden" }} onKeyDown={(event) => navigate(event, submenu.current, true)}>
      {openItem.items.map((item) => entry(item, true))}
    </div> : null}
  </>, document.body);
}

import type { ReactNode } from "react";
import { BotIcon, FileIcon, FolderIcon, ImageIcon, MessagesSquareIcon, MonitorIcon, ServerIcon, Settings2Icon } from "lucide-react";
import type { ComposerSuggestion } from "../../shared/bridge";

/** A row of the menu. The extension does not know the pictures of the message; the page adds them. */
export type MenuItem = ComposerSuggestion | { readonly id: string; readonly label: string; readonly description: string; readonly kind: "picture"; readonly key: string; readonly previewUrl: string | undefined; readonly filter?: undefined; readonly threadContext?: undefined };
function SuggestionIcon({ item }: { readonly item: MenuItem }) {
  if (item.kind === "picture") return item.previewUrl ? <img className="attachment-thumb" src={item.previewUrl} alt="" /> : <ImageIcon size={14} />;
  if (item.filter && item.filter.kind === null) return item.filter.local ? <MonitorIcon size={14} /> : <ServerIcon size={14} />;
  const kind = item.filter?.kind ?? item.kind;
  return kind === "thread" || kind === "session" ? <MessagesSquareIcon size={14} /> : kind === "file" ? <FileIcon size={14} /> : kind === "directory" || kind === "project" ? <FolderIcon size={14} /> : kind === "named-model" || item.filter?.kind === "model" ? <BotIcon size={14} /> : kind === "skill" ? <Settings2Icon size={13} /> : null;
}
export function ComposerSuggestions({ row, items, selected, pending, error, empty, onSelect, onHighlight }: {
  /** The filters above the list of `@`. */
  readonly row?: ReactNode;
  readonly items: ReadonlyArray<MenuItem>; readonly selected: number; readonly pending: boolean;
  readonly error: string | undefined; readonly empty: string; readonly onSelect: (item: MenuItem) => void; readonly onHighlight: (index: number) => void;
}) {
  return <div className={row ? "composer-menu filtered" : "composer-menu"}>{row}<div className="composer-suggestions" role="listbox" aria-label="Composer suggestions" id="composer-suggestions">
    {items.map((item, index) => <button key={item.id} id={`composer-suggestion-${index}`} type="button" role="option" data-side-chat-id={item.threadContext?.threadId} aria-selected={index === selected} aria-disabled={item.filter?.away}
      className={index === selected ? "selected" : ""} onPointerDown={(event) => event.preventDefault()} onClick={() => onSelect(item)} onPointerMove={() => onHighlight(index)}>
      <SuggestionIcon item={item} />
      <span className="suggestion-label">{item.label}</span><span className="suggestion-description">{item.description}</span>
      {item.kind === "project" && item.machineFile ? <span className="suggestion-machine">{item.machineFile.file.machine}</span> : null}
    </button>)}
    {pending ? <p role="status">Searching…</p> : error ? <p role="status">{error}</p> : items.length === 0 ? <p role="status">{empty}</p> : null}
  </div></div>;
}

import { Editor, type NodeViewRendererProps } from "@tiptap/core";
import { newlineInCode, splitBlockKeepMarks } from "@tiptap/pm/commands";
import { closeHistory, isHistoryTransaction, redo, redoDepth, undo, undoDepth } from "@tiptap/pm/history";
import type { Node as DocumentNode } from "@tiptap/pm/model";
import { Fragment, Slice } from "@tiptap/pm/model";
import { AllSelection, EditorState, Plugin, PluginKey, TextSelection, type Transaction } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import type { EditorView, NodeView } from "@tiptap/pm/view";
import { convertCodeFenceOnEnter, exitCodeBlockOnClosingFence, exitCodeBlockOnTrailingBlankLines, indentedNewlineInCodeBlock, selectionInOneCodeBlock } from "@t3tools/client-runtime/composer-editor/code-block";
import { draftPictureMoves, moveDraftPictures, type DraftPictureMove } from "@t3tools/client-runtime/composer-editor/draft-pictures";
import { composerLinkElements, composerLinkPosition, linkSelectedWords, type ComposerLinkElements } from "@t3tools/client-runtime/composer-editor/links";
import { bareWebAddresses, inlineMarkdownLinks } from "@t3tools/shared/inlineLinks";
import { collapseShownMarkdownSource } from "@t3tools/client-runtime/composer-editor/markdown-source";
import { hasNewListNumbers, listNumberAt, markListsRebuilt, setListNumber, type ListNumberPlace } from "@t3tools/client-runtime/composer-editor/list-numbers";
import { COMPOSER_UNDO_GROUP_DELAY, markChangeKind } from "@t3tools/client-runtime/composer-editor/undo-grouping";
import { MARKDOWN_SOURCE_MARK } from "@t3tools/client-runtime/composer-editor/rich-text";
import { flatToMarkdown, flatToPm, markdownToFlat, pmToFlat, serializedMarkdownOffset, serializeEditorDoc, skillChipReplacements, splitOrLiftListItem, stepCaretAcrossStyledEdge, surroundSelectionWithMark } from "@t3tools/client-runtime/composer-editor/rich-text-doc";
import { caretLineDirection } from "@t3tools/client-runtime/composer-editor/text-direction";
import { convertTypedTable, handleTableKey, insertTable, pasteTableCells, serializeTableCells, tableCellAt, type TableCellPlace } from "@t3tools/client-runtime/composer-editor/tables";
import { buildBlocks, buildCellContent, buildMessage, ownReferences, REFERENCE_NODE, type MessageParts } from "../../shared/messageDocument";
import { cellMarkdown, unescapeBars } from "../../shared/tableText";
import type { TextSelection as TextRange } from "../../shared/composerAttachments";
import { staleQuoteLabels } from "../../shared/composerContext";
import { serializeAssistantCitation, withAssistantCitationComment, type AssistantCitation } from "../../shared/messageCitations";
import { cleanWords, pictureLabel, type LabelName } from "../../shared/pictureLabels";
import { focusLabelWords, labelWordsOf, type LabelEdits } from "./LabelWords";
import "./fieldInPage";
import { registerOwnUndo } from "../ownUndo";
import { pastedTableMarkdown } from "../pastedTable";
import { besideAfter, changeBeside, type Beside, type BesideChange } from "./draftBeside";
import { EXACT, isChip, messageExtensions, SETTLED, WRITTEN_OVER } from "./extensions";
import type { TableAction } from "../../shared/bridge";
import { TABLE_ACTIONS } from "./table";

export interface MessageChange extends TextRange {
  readonly value: string;
  readonly textChanged: boolean;
  /** `user`: typed, pasted by the browser or dropped. The others are ours, or a step back or forward. */
  readonly by: "user" | "program" | "history";
  /** Pictures that joined or left the message with this step. None are named when another text was put in its place. */
  readonly moves?: ReadonlyArray<DraftPictureMove>;
  /** What the labels stand for from now on, and the time, when that changed with this step. */
  readonly beside?: Beside | undefined;
  /** What the labels of pictures say, when a key or a step changed that. */
  readonly names?: ReadonlyArray<LabelName>;
}
export interface MessageHandlers {
  readonly change: (change: MessageChange) => void;
  /** True when the key is dealt with. */
  readonly key: (event: KeyboardEvent) => boolean;
  /** True when it is dealt with, else the pictures that come back with the text, and whether that is to stay as it is. */
  readonly paste: (event: ClipboardEvent) => true | { readonly pictures: ReadonlyArray<string>; readonly asText: boolean };
  /** Which pictures an edit takes along. */
  readonly pictures: (edit: { readonly before: string; readonly after: string; readonly everything: boolean }) => ReadonlyArray<DraftPictureMove>;
  /** What stands beside the text and changes with an edit of the user's. */
  readonly beside: (after: string) => BesideChange | null;
  /** `said`: what is marked in a table, which is not a piece of the text. */
  readonly copy: (event: ClipboardEvent, cut: boolean, marked: TextRange, said?: string) => boolean;
  /** New words for the comment of a quote that the draft keeps beside its text. */
  readonly comment: (contextId: string, words: string) => BesideChange | null;
  readonly listAssist: () => boolean;
}
export interface MessageChip { readonly dom: HTMLElement; readonly node: DocumentNode; /** Where it stands in the Markdown. */ readonly range: () => TextRange | null; /** Its words, edited where they stand. */ readonly edits: LabelEdits }
/** A numbered item of the text as it is now. */
export interface NumberedPlace extends ListNumberPlace { readonly doc: DocumentNode; readonly box: DOMRect }
/** What a key in a label's words typed. */
const NAMED = "message-label-named";
/** Typing in a label without a pause is one step, as in T3 Code. The history joins changes that say they are one word of an input method. */
interface LabelRun { readonly dom: HTMLElement; readonly id: number; readonly at: number }
let labelRuns = 0;
/** A cell of a table in the text as it is now. */
export interface TablePlace extends TableCellPlace { readonly doc: DocumentNode }
/** Where two documents begin to differ, and where that ends in each. */
function difference(old: DocumentNode, next: DocumentNode): readonly [start: number, end: number, nextEnd: number] | null {
  const start = old.content.findDiffStart(next.content); if (start === null) return null;
  const { a, b } = old.content.findDiffEnd(next.content)!, overlap = Math.max(0, start - Math.min(a, b)); return [start, a + overlap, b + overlap];
}
const CLOSERS: Record<string, string> = { "(": ")", "[": "]", "{": "}", "'": "'", '"': '"', "“": "”", "`": "`", "<": ">", "«": "»", "*": "*", _: "_", $: "$" };

/**
 * The message box's text field. Outside it all positions are places in the Markdown text, as they were in a plain text field. It keeps an undo
 * of its own: the browser has one undo order for the whole page, and would take back what this document never did.
 */
export class MessageField {
  readonly editor: Editor;
  readonly dom: HTMLElement;
  private parts: MessageParts = { contexts: [], attachments: [] };
  private last: { value: string; start: number; end: number } = { value: "", start: 0, end: 0 };
  private readonly chips = new Map<HTMLElement, MessageChip>();
  private shown: ReadonlyArray<MessageChip> = [];
  private readonly listeners = new Set<() => void>();
  private end: () => void = () => undefined;
  /** The state after Ctrl+A in an empty box, which has nothing else to show for it. */
  private everything: EditorState | undefined;
  private program = false;
  private written: { readonly doc: DocumentNode; readonly map: ReturnType<typeof serializeEditorDoc> } | undefined;
  /** Locked for the user only, as while the message is being sent. The cursor stays, and so does undo. */
  readOnly = false;
  private labelRun: LabelRun | undefined;

  private handlers!: { readonly current: MessageHandlers };

  constructor() {
    this.editor = new Editor({
      element: document.createElement("div"), extensions: messageExtensions((props) => this.chip(props), (transaction) => this.complete(transaction)), enablePasteRules: false,
      // Works out every deletion again from its steps, for a listener nobody has: seconds in a long message.
      enableCoreExtensions: { delete: false },
      editorProps: {
        handleKeyDown: (view, event) => this.key(view, event),
        handleTextInput: (view, from, to, text) => this.surround(view, from, to, text),
        handlePaste: (_view, event) => this.paste(event),
        // Files go to the box around the text; what is dragged inside the text is the editor's own to move.
        handleDrop: (view, event, _slice, moved) => {
          if (event.dataTransfer?.files.length) return true;
          const text = moved || view.dragging ? "" : plainText(event.dataTransfer), at = view.posAtCoords({ left: event.clientX, top: event.clientY });
          if (!text || !at || this.readOnly) return false;
          const start = this.toMarkdown(at.pos); this.replace(start, start, this.fit(start, start, this.roomed(text, at.pos))); view.focus(); return true;
        },
        handleDOMEvents: { beforeinput: (_view, event) => this.insertWords(event), keydown: (_view, event) => { this.catchUp(); this.trustKeys(); return this.shortcut(event); }, keyup: () => { this.catchUp(); return false; }, paste: () => { this.catchUp(); return false; }, copy: (_view, event) => { this.catchUp(); return this.copy(event, false); }, cut: (_view, event) => { this.catchUp(); return this.copy(event, true); } },
      },
    });
    this.dom = this.editor.view.dom; this.dom.messageField = this;
    this.editor.registerPlugin(new Plugin({ key: new PluginKey("message-lock"), filterTransaction: (tr) => !tr.docChanged || !this.readOnly || this.program }));
    this.editor.on("transaction", ({ transaction }) => this.tell(transaction));
  }
  show(handlers: { readonly current: MessageHandlers }, place: HTMLElement): void {
    this.handlers = handlers; place.append(this.dom);
    this.end = registerOwnUndo(this.dom, { step: (back) => this.step(back), isComposing: () => this.editor.view.composing });
  }
  /** Out of the page, with its undo. The browser does not tell a field that goes that it lost the keyboard. */
  hide(): void {
    const { focused } = this; this.end(); this.dom.remove(); if (focused) this.dom.dispatchEvent(new FocusEvent("blur"));
  }
  destroy(): void { this.editor.destroy(); }
  get hasSteps(): boolean { const { state } = this.editor; return undoDepth(state) > 0 || redoDepth(state) > 0; }

  get value(): string { return this.map().value; }
  get selectionStart(): number { return this.toMarkdown(this.editor.state.selection.from); }
  get selectionEnd(): number { const { from, to } = this.editor.state.selection; return from === to ? this.toMarkdown(from) : Math.max(this.toMarkdown(from), this.toMarkdown(to)); }
  get isConnected(): boolean { return this.dom.isConnected; }
  get disabled(): boolean { return !this.editor.isEditable; }
  set disabled(value: boolean) { if (value === this.editor.isEditable) this.editor.setEditable(!value, false); }
  get focused(): boolean { return this.dom.ownerDocument.activeElement === this.dom; }
  focus(): void {
    // Also when it has the focus already: VS Code can have taken the keyboard from the whole page. This way writes the selection at once.
    if (this.editor.isEditable) this.editor.view.focus(); else this.dom.focus({ preventScroll: true });
  }
  /** Marks a range. The styles it touches show their Markdown then, which moves what is behind them, so it is placed twice. */
  setSelectionRange(start: number, end = start): void { this.run(() => {
    const source = this.value;
    for (let pass = 0; pass < 2; pass += 1) {
      const { state } = this.editor, from = this.toDocument(source, start), to = start === end ? from : this.toDocument(source, end);
      if (state.selection.from === from && state.selection.to === to) return;
      this.dispatch(state.tr.setSelection(TextSelection.between(state.doc.resolve(from), state.doc.resolve(Math.max(from, to)))));
    }
  }); }
  /** Whether the cursor stands on the first or the last line as it is drawn, where an arrow has nowhere to go. */
  onEdgeLine(edge: "first" | "last"): boolean {
    const { view, state: { doc, selection } } = this.editor; if (!selection.empty) return false;
    if (this.value === "") return true;
    const at = view.coordsAtPos(selection.head), end = view.coordsAtPos((edge === "first" ? TextSelection.atStart(doc) : TextSelection.atEnd(doc)).head);
    return Math.abs(at.top + at.bottom - end.top - end.bottom) < at.bottom - at.top;
  }
  scrollToCaret(): void { this.dispatch(this.editor.state.tr.scrollIntoView()); }
  /** A chip gets its size once it is drawn, and the cursor its place with it. */
  revealCaret(): void { requestAnimationFrame(() => { if (this.isConnected) this.scrollToCaret(); }); }

  /** The browser tells of a moved cursor up to a frame later, and a key, or one who asks for the cursor's place, can come before that. The observer is the editor's own, only its type is missing. */
  private catchUp(): void { const { view } = this.editor; if (!view.composing) (view as unknown as { readonly domObserver: { flush(): void } }).domObserver.flush(); }
  /** For a moment after it gets the focus the editor takes a cursor at the very start for the browser's doing and puts it back. A key that goes there is the user's. */
  private trustKeys(): void { (this.editor.view as unknown as { readonly input: { lastFocus: number } }).input.lastFocus = 0; }
  /**
   * One undo step. Only what differs is replaced, so all around it keeps its state, and the cursor stays where it was unless told. `moves`:
   * pictures that go with it, `beside`: what else does; `settled` when those are all.
   */
  replace(start: number, end: number, text: string, selection?: TextRange | "keep", moves: ReadonlyArray<DraftPictureMove> = [], settled = false, beside: BesideChange | null = null): void {
    const before = this.value, next = before.slice(0, start) + text + before.slice(end), old = this.editor.state, from = selection === "keep" ? null : selection?.start ?? start + text.length, cell = /\n|(?<!\\)\|/.test(text) ? null : this.cellOf(start, end);
    if (cell) {
      const tr = this.writeInCell(cell, buildCellContent(old.schema, text, this.parts), selection === "keep");
      for (const move of moves) moveDraftPictures(tr, move);
      if (beside) changeBeside(tr, beside);
      if (settled) tr.setMeta(SETTLED, true);
      this.run(() => this.dispatch(closeHistory(tr).scrollIntoView(), true)); if (from === null) return;
      if (typeof selection === "object" && (selection.start !== selection.end || from !== start + text.length)) this.setSelectionRange(selection.start, selection.end);
      this.revealCaret(); return;
    }
    this.run(() => {
      let tr = old.tr; const doc = buildMessage(old.schema, next, this.parts), differs = difference(old.doc, doc);
      if (differs) {
        const [first, a, b] = differs;
        tr.replace(first, a, doc.slice(first, b));
        // A part can fit in another way than it stood in its own document, as a line after a list.
        if (!tr.doc.eq(doc)) tr = old.tr.replaceWith(0, old.doc.content.size, doc.content);
        // Placed with the text: a selection around all of it would lay open every bold word, only to fold them again a moment later.
        if (from !== null) tr.setSelection(TextSelection.near(tr.doc.resolve(this.toDocument(next, from, tr.doc)), -1));
      }
      for (const move of moves) moveDraftPictures(tr, move);
      if (beside) changeBeside(tr, beside);
      if (settled) tr.setMeta(SETTLED, true); else markListsRebuilt(tr);
      if (before !== next || tr.docChanged) this.dispatch(closeHistory(tr).scrollIntoView(), true);
    });
    if (from === null) return;
    const to = selection === "keep" ? from : selection?.end ?? from, placed = this.value === next ? (at: number) => at : hasNewListNumbers(this.editor.state) ? (at: number) => sameInLine(next, this.value, at) : (at: number) => this.toMarkdown(this.toDocument(next, at));
    this.setSelectionRange(placed(from), placed(to)); this.revealCaret();
  }
  /** Another text altogether, as of another draft. There is nothing to undo then. */
  load(text: string, tell = false): void {
    const { schema, plugins } = this.editor.state;
    this.run(() => {
      const doc = buildMessage(schema, text, this.parts);
      this.editor.view.updateState(EditorState.create({ doc, plugins: [...plugins], selection: TextSelection.atEnd(doc) }));
      this.last = { value: this.value, start: this.selectionStart, end: this.selectionEnd };
    });
    // A table is written anew in the one way that all know.
    if (tell || this.value !== text) this.handlers.current.change({ ...this.last, textChanged: true, by: "program" });
  }
  /** Marks what came to life while typing: a picture's label, a file's name or a skill written out by hand. */
  settle(): void {
    const { value, parts } = this, skills = (!!parts.skill && value.includes("$")) || (!!parts.model && value.includes("model:"));
    if (skills || value.includes("[Image ") || parts.contexts.some(({ type }) => type === "file")) this.setParts(parts, skills);
  }
  /** What the text's references stand for. A label that came to life, or lost its picture, changes its look and not the text, so there is no step. */
  setParts(parts: MessageParts, skills = true): void {
    this.parts = parts;
    const { state } = this.editor, { doc, schema } = state, tr = state.tr.setMeta("addToHistory", false), map = this.map(), type = schema.nodes[REFERENCE_NODE]!;
    if (this.editor.view.composing) return;
    const own = ownReferences(map.value, parts), changes: Array<{ from: number; to: number; node: DocumentNode }> = [];
    for (const run of map.runs) {
      const textStart = run.mdStart + run.openLen;
      if (run.kind === "token") {
        const node = doc.nodeAt(run.pmPos)!; if (node.type !== type || node.attrs.kind !== "picture" && node.attrs.kind !== "editor-file") continue;
        const now = own.find(({ start }) => start === textStart); if (now && now.attrs.contextId === node.attrs.contextId && now.attrs.kind === node.attrs.kind) continue;
        changes.push({ from: run.pmPos, to: run.pmPos + 1, node: now ? type.create(now.attrs, null, node.marks) : schema.text(String(node.attrs.source), node.marks) });
      } else if (run.kind === "text" && run.docLen && run.nodeName !== "codeBlock") for (const { start, end, attrs } of own) {
        if (start < textStart || end > textStart + run.docLen) continue;
        const from = run.pmPos + start - textStart; changes.push({ from, to: from + end - start, node: type.create(attrs, null, doc.nodeAt(from)?.marks) });
      }
    }
    if (skills) changes.push(...skillChipReplacements(doc, parts.skill ?? (() => null), parts.model));
    if (!changes.length) return;
    for (const { from, to, node } of changes.sort((a, b) => b.from - a.from)) tr.replaceWith(from, to, node);
    this.run(() => this.dispatch(tr));
  }
  toggleMark(name: "bold" | "italic" | "strike" | "code"): void { this.editor.view.focus(); this.run(() => this.editor.chain().command(collapseShownMarkdownSource).toggleMark(name).scrollIntoView().run()); }
  /** The language of code, a heading's size and so on stay as they are; a list goes on with its next item. */
  newLine(): boolean {
    const { editor } = this, { view } = editor, { state } = view, send = (tr: Transaction) => view.dispatch(tr.scrollIntoView());
    if (this.readOnly) return true;
    if (tableCellAt(state.selection.$from)) { if (state.selection instanceof TextSelection) send(state.tr.replaceSelectionWith(state.schema.nodes.hardBreak!.create(), false)); return true; }
    const typed = convertTypedTable(state, (markdown) => buildBlocks(markdown, this.parts)); if (typed) { send(typed); return true; }
    if (selectionInOneCodeBlock(state)) return exitCodeBlockOnClosingFence(state, send) || exitCodeBlockOnTrailingBlankLines(view) || indentedNewlineInCodeBlock(state, send) || newlineInCode(state, send);
    if (convertCodeFenceOnEnter(state, (tr) => view.dispatch(tr))) return true;
    if (editor.isActive("taskItem") || editor.isActive("listItem")) {
      if (this.handlers.current.listAssist() ? splitOrLiftListItem(editor, collapseShownMarkdownSource) : this.outOfList()) return true;
    }
    if (editor.isActive("blockquote") && !state.selection.$from.parent.content.size && editor.commands.lift("blockquote")) return true;
    return editor.chain().command(collapseShownMarkdownSource).command(({ state: at, dispatch }) => splitBlockKeepMarks(at, dispatch)).scrollIntoView().run();
  }

  subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  /** The places of the links, which are drawn as their words. */
  get links(): ComposerLinkElements { return composerLinkElements(this.editor); }
  /** Puts the cursor into a link, which shows its Markdown then. */
  editLink(element: HTMLElement): void {
    const at = composerLinkPosition(this.editor.view, element); if (at === null) return;
    this.focus(); const { state } = this.editor; this.run(() => this.dispatch(state.tr.setSelection(TextSelection.create(state.doc, at)).scrollIntoView()));
  }
  /** The numbered item under a right-click, or at the cursor for the menu key. Its number stands outside it, in the margin of the list. */
  numberAt(target: EventTarget | null, y: number, byKey: boolean): NumberedPlace | null {
    const { view, state } = this.editor; if (this.disabled || this.readOnly || !(target instanceof Element)) return null;
    const item = target.matches("ol, ul") ? [...target.children].find((item) => y < item.getBoundingClientRect().bottom) : target.closest("li");
    const at = byKey ? state.selection.from : item && this.dom.contains(item) ? view.posAtDOM(item, 0) : null, place = at === null ? null : listNumberAt(state.doc.resolve(at)), dom = place && view.nodeDOM(place.itemPos);
    return dom instanceof Element ? { ...place!, doc: state.doc, box: dom.getBoundingClientRect() } : null;
  }
  /** Gives the item another number, unless the text changed since it was asked. */
  setNumber({ itemPos, doc }: NumberedPlace, number: number): void {
    const { state } = this.editor; if (this.disabled || this.readOnly || state.doc !== doc) return;
    this.focus(); this.dispatch(closeHistory(setListNumber(state, itemPos, number)), true);
  }
  /** `cell`: the cursor is in one, `wider`: more of a table is marked. Lists, code and the like cannot stand in a table. */
  get table(): "cell" | "wider" | null {
    const { doc, selection: { $from, $to, from, to } } = this.editor.state, one = tableCellAt($from), other = tableCellAt($to);
    if (one && other && one.tablePos === other.tablePos && one.row === other.row && one.column === other.column) return "cell";
    let holds = !!one || !!other; if (!holds && from !== to) doc.nodesBetween(from, to, (node) => { if (node.type.name === "table") holds = true; return false; }); return holds ? "wider" : null;
  }
  /** Three columns and two rows, on the line of the cursor or below it. */
  insertTable(): void { if (this.disabled || this.readOnly || this.table) return; this.focus(); this.dispatch(insertTable(this.editor.state), true); this.revealCaret(); }
  /** What a key does in a table and nowhere else. */
  tableKey(event: KeyboardEvent): boolean {
    if (this.disabled || !tableCellAt(this.editor.state.selection.$from) || this.readOnly && (event.key === "Enter" || event.key === "Tab")) return false;
    return handleTableKey(this.editor, event);
  }
  /** The cell under a right-click, or at the cursor for the menu key. */
  cellAt(target: EventTarget | null, byKey: boolean): TablePlace | null {
    const { view, state } = this.editor, cell = target instanceof Element ? target.closest("td") : null; if (this.disabled || this.readOnly) return null;
    const at = byKey ? state.selection.from : cell && this.dom.contains(cell) ? view.posAtDOM(cell, 0) : null, place = at === null ? null : tableCellAt(state.doc.resolve(at)); return place && { ...place, doc: state.doc };
  }
  /** Adds or removes a row or a column there, unless the text changed since it was asked. */
  changeTable({ doc, ...place }: TablePlace, action: string): void {
    const { state } = this.editor, act = TABLE_ACTIONS[action as TableAction]; if (!act || this.disabled || this.readOnly || state.doc !== doc) return;
    this.focus(); this.dispatch(act(state.tr, place), true);
  }
  /** Text that goes into the cell that holds this range, else the text as it is. */
  fit(start: number, end: number, text: string): string { return /[\n|]/.test(text) && this.cellOf(start, end) ? cellMarkdown(text) : text; }
  /** A text with a table at an edge, written as the box writes it, on lines of its own. Null for any other. */
  apart(text: string, { start, end }: TextRange): (TextRange & { readonly text: string }) | null {
    const body = text.replace(/^\n+|\s+$/g, ""), blocks = body.includes("|") ? buildBlocks(body, this.parts) : [], isTable = (block: typeof blocks[number] | undefined) => block?.type === "table"; if (!isTable(blocks[0]) && !isTable(blocks.at(-1))) return null;
    const before = this.value.slice(0, start), rest = this.value.slice(end), own = serializeEditorDoc(buildMessage(this.editor.schema, body, this.parts)).value.trimEnd(), lines = isTable(blocks.at(-1)) ? /^\n{0,2}/.exec(rest)![0].length : 0;
    return { start, end: end + lines, text: (isTable(blocks[0]) && before ? "\n".repeat(2 - /\n{0,2}$/.exec(before)![0].length) : "") + own + (!isTable(blocks.at(-1)) ? "" : rest.length > lines ? "\n\n" : "\n") };
  }
  /** Text or a table over what is marked in a table, as one step. False outside one. */
  pasteInTable(text: string, pictures: ReadonlyArray<string> = [], beside: BesideChange | null = null): boolean {
    const { state } = this.editor, { selection, schema } = state, cells = selection instanceof CellSelection; if (!cells && this.table !== "cell") return false;
    if (beside) this.parts = { ...this.parts, contexts: beside.after.contexts };
    const [only, ...rest] = buildBlocks(text.trim(), this.parts), content = only?.type === "table" && !rest.length ? null : buildCellContent(schema, cellMarkdown(text), this.parts);
    const tr = !content ? pasteTableCells(state, schema.nodeFromJSON(only)) : cells ? state.tr.replaceSelection(new Slice(Fragment.from(content), 0, 0)) : this.writeInCell(selection, content);
    if (pictures.length) moveDraftPictures(tr, { pictureIds: pictures, joins: true });
    if (beside) changeBeside(tr, beside);
    this.dispatch(closeHistory(tr).scrollIntoView(), true); this.revealCaret(); return true;
  }
  /** Where a range of the text stands in the document, when it is in one cell. */
  private cellOf(start: number, end: number): { readonly from: number; readonly to: number } | null {
    const { doc } = this.editor.state; if (!this.value.includes("|")) return null;
    const from = this.toDocument(this.value, start), to = start === end ? from : this.toDocument(this.value, end), one = tableCellAt(doc.resolve(from)), other = tableCellAt(doc.resolve(to));
    return one && other && one.tablePos === other.tablePos && one.row === other.row && one.column === other.column && this.toMarkdown(from) === start && this.toMarkdown(to) === end ? { from, to } : null;
  }
  /** What is marked in a cell, its line breaks as lines of their own. One written in code there stays as it is. */
  private cellText({ from, to }: { readonly from: number; readonly to: number }): string {
    const ends = [from]; this.editor.state.doc.nodesBetween(from, to, (node, at) => { if (node.type.name === "hardBreak") ends.push(at, at + node.nodeSize); }); ends.push(to);
    return ends.flatMap((at, index) => index % 2 ? [] : [unescapeBars(this.value.slice(this.toMarkdown(at), this.toMarkdown(ends[index + 1]!)))]).join("\n");
  }
  private writeInCell({ from, to }: { readonly from: number; readonly to: number }, content: ReadonlyArray<DocumentNode>, keep = false): Transaction {
    const tr = this.editor.state.tr.replaceWith(from, to, content); return keep ? tr : tr.setSelection(TextSelection.create(tr.doc, from + content.reduce((sum, { nodeSize }) => sum + nodeSize, 0)));
  }
  /** The chips to draw. */
  chipsShown = (): ReadonlyArray<MessageChip> => this.shown;
  private noteChips(): void { this.shown = [...this.chips.values()]; for (const listener of this.listeners) listener(); }
  private chip({ node, getPos }: NodeViewRendererProps): NodeView {
    const dom = document.createElement("span"); dom.className = "message-chip"; dom.contentEditable = "false"; let present = node;
    const range = () => { const at = getPos(); if (at === undefined) return null; const run = this.map().runs.find((entry) => entry.pmPos === at && entry.kind === "token"); return run ? { start: run.mdStart + run.openLen, end: run.mdStart + run.mdLen - run.closeLen } : null; };
    const note = () => { dom.dataset.source = String(present.attrs.source || `$${present.attrs.skillName}`); this.chips.set(dom, { dom, node: present, range, edits }); this.noteChips(); };
    const edits = this.labelEdits(dom, getPos);
    note();
    return { dom, ignoreMutation: () => true, stopEvent: (event) => event.target instanceof Element && event.target.closest("button, a, input, [data-label-words]") !== null && !/^(drag|drop|copy|cut|paste)/.test(event.type),
      update: (next) => { if (next.type !== present.type) return false; if (next !== present) { present = next; note(); } return true; },
      destroy: () => { this.chips.delete(dom); this.noteChips(); } };
  }

  private labelEdits(dom: HTMLElement, getPos: () => number | undefined): LabelEdits {
    const here = () => { const at = getPos(), node = at === undefined ? null : this.editor.state.doc.nodeAt(at); return node && isChip(node.type.name) ? { at: at!, node } : null; };
    const put = (at: number) => { this.focus(); const { state } = this.editor; this.dispatch(state.tr.setSelection(TextSelection.create(state.doc, at)).scrollIntoView()); this.revealCaret(); };
    const leave: LabelEdits["leave"] = (to, skipsSpace) => {
      const chip = here(); if (!chip) { this.focus(); return; }
      const { doc } = this.editor.state, end = chip.at + chip.node.nodeSize;
      // The space that a new label brings along ends its line. One before another word stays behind the cursor, or that word would stick to what is typed.
      put(to === "before" ? chip.at : skipsSpace && doc.resolve(end).end() === end + 1 && doc.textBetween(end, end + 1) === " " ? end + 1 : end);
    };
    return {
      editable: () => !this.disabled && !this.readOnly, leave,
      write: (words, isPaste) => { const chip = here(); return !!chip && !this.disabled && !this.readOnly && this.nameLabel(dom, chip.at, chip.node, words, isPaste); },
      enter: () => {
        const chip = here(); if (!chip) return; const { tr } = this.editor.state, behind = TextSelection.create(tr.doc, chip.at + chip.node.nodeSize);
        if (!tr.selection.eq(behind)) this.dispatch(tr.setSelection(behind));
      },
      leaveToLine: (x, y, otherwise) => {
        const chip = here(), { top, bottom } = this.dom.getBoundingClientRect(), at = y > top && y < bottom ? this.editor.view.posAtCoords({ left: x, top: y }) : null;
        if (at && !(chip && at.pos >= chip.at && at.pos <= chip.at + chip.node.nodeSize)) put(at.pos); else leave(otherwise);
      },
      pass: (event) => {
        if (event.key === "Tab" && !event.ctrlKey && !event.metaKey && !event.altKey && this.table) { this.focus(); return this.tableKey(event); }
        if (event.key !== "Enter" || !event.ctrlKey && !event.metaKey && !event.altKey) return false;
        leave("behind"); this.handlers.current.key(event); return true;
      },
    };
  }
  /** The label's words are the user's from the first key on, so nothing in the draft is ever older than what is seen. */
  private nameLabel(dom: HTMLElement, at: number, node: DocumentNode, words: string, isPaste: boolean): boolean {
    const { tr } = this.editor.state, { attrs } = node, before = this.labelRun, now = Date.now(), goesOn = !isPaste && before?.dom === dom && now - before.at < COMPOSER_UNDO_GROUP_DELAY;
    if (attrs.kind === "picture") {
      const label = cleanWords(words), number = this.parts.attachments.find(({ key }) => key === attrs.contextId)?.number; if (label === attrs.label || number === undefined) return number !== undefined;
      const name: LabelName = { key: String(attrs.contextId), words: label, ...(goesOn ? { over: String(attrs.label) } : {}) };
      tr.setNodeMarkup(at, undefined, { ...attrs, label, source: pictureLabel(number, label) }, node.marks).setMeta(NAMED, [name]);
    } else if (attrs.citation) {
      const citation = withAssistantCitationComment(attrs.citation as AssistantCitation, words), source = serializeAssistantCitation(citation); if (source === attrs.source) return true;
      tr.setNodeMarkup(at, undefined, { ...attrs, citation, source }, node.marks);
    } else {
      const change = this.handlers.current.comment(String(attrs.contextId), words); if (!change) return false;
      // Before the step is made: it brings the quote's label along, which begins with the comment.
      this.parts = { ...this.parts, contexts: change.after.contexts }; changeBeside(tr, change);
    }
    this.labelRun = isPaste ? undefined : { dom, id: goesOn ? before.id : labelRuns += 1, at: now };
    this.dispatch(markChangeKind(tr, "label").setMeta("composition", this.labelRun?.id ?? (labelRuns += 1)).setMeta(SETTLED, true), true); return true;
  }
  /** What a label says now, to see whether a step changed it. */
  private wordsOf(chip: MessageChip | undefined): string | undefined {
    if (!chip) return undefined; const { attrs } = chip.node; if (attrs.kind === "picture") return String(attrs.label);
    const kept = this.parts.contexts.find((context) => context.type === "assistant" && context.contextId === attrs.contextId);
    return (attrs.citation as AssistantCitation | null)?.comment ?? (kept?.type === "assistant" ? kept.citation.comment : undefined) ?? "";
  }

  /** The document as Markdown, with the places of both. One key asks for it several times. */
  private map(doc = this.editor.state.doc): ReturnType<typeof serializeEditorDoc> { if (this.written?.doc !== doc) this.written = { doc, map: serializeEditorDoc(doc) }; return this.written.map; }
  private toMarkdown(position: number): number { const map = this.map(); return Math.max(0, Math.min(map.value.length, flatToMarkdown(map, pmToFlat(map, position)))); }
  private toDocument(source: string, offset: number, doc?: DocumentNode): number {
    const map = this.map(doc);
    return flatToPm(map, markdownToFlat(map, serializedMarkdownOffset(source, map.value, Math.max(0, Math.min(source.length, offset)))));
  }
  private run(edit: () => void): void { const outer = this.program; this.program = true; try { edit(); } finally { this.program = outer; } }
  private dispatch(tr: Transaction, ours = false): void { if (ours) tr.setMeta(EXACT, true); this.editor.view.dispatch(tr); }
  /** What an edit brings along becomes a part of its step: the numbers of the quotes, and for one of the user's the pictures and what else belongs to the text. Undo and redo have it all in theirs already. */
  private complete(tr: Transaction): void {
    if (!tr.docChanged || isHistoryTransaction(tr) || tr.getMeta("addToHistory") === false) return;
    this.numberQuotes(tr); if (tr.getMeta(SETTLED)) return;
    const { from, to } = this.editor.state.selection, after = this.map(tr.doc).value, beside = this.handlers.current.beside(after);
    for (const move of this.handlers.current.pictures({ before: this.value, after, everything: !tr.getMeta(WRITTEN_OVER) && this.coversAll(from, to) })) moveDraftPictures(tr, move);
    if (beside) changeBeside(tr, beside);
  }
  /** While an input method writes nothing else may change. The message box does it afterwards then, as a step of its own. */
  private numberQuotes(tr: Transaction): void {
    if (this.editor.view.composing || !this.parts.contexts.some(({ type }) => type === "assistant")) return;
    const map = this.map(tr.doc);
    // One label is as long as another in the document, so the places hold.
    for (const { start, label, source } of staleQuoteLabels(map.value, this.parts.contexts)) {
      const run = map.runs.find((run) => run.kind === "token" && run.mdStart + run.openLen === start), node = run && tr.doc.nodeAt(run.pmPos);
      if (node?.type.name === REFERENCE_NODE) tr.setNodeMarkup(run!.pmPos, undefined, { ...node.attrs, label, source });
    }
  }
  private tell(transaction: Transaction): void {
    const { value } = this, start = this.selectionStart, end = this.selectionEnd, before = this.last, moves = draftPictureMoves(transaction), beside = besideAfter(transaction);
    if (value === before.value && start === before.start && end === before.end && !moves.length && !beside) return;
    this.last = { value, start, end }; if (beside) this.parts = { ...this.parts, contexts: beside.contexts };
    const back = isHistoryTransaction(transaction), names = back ? this.shown.flatMap(({ node: { attrs } }) => attrs.kind === "picture" ? [{ key: String(attrs.contextId), words: String(attrs.label) }] : []) : transaction.getMeta(NAMED) as LabelName[] | undefined;
    this.handlers.current.change({ ...this.last, textChanged: value !== before.value, by: back ? "history" : this.program ? "program" : "user", moves, beside, ...(names?.length ? { names } : {}) });
  }
  /** Showing and hiding the characters of a style are steps of the document that change nothing in the text, so one press goes over them. One that changes what belongs to the text counts. */
  private step(forward: boolean): void {
    if (this.disabled || this.readOnly) return;
    const { value } = this, { view } = this.editor, used = labelWordsOf(this.dom.ownerDocument.activeElement), label = used && this.dom.contains(used) ? this.shown.find(({ dom }) => dom.contains(used)) : undefined, said = this.wordsOf(label); let made: Transaction | undefined;
    this.labelRun = undefined;
    const move = () => (forward ? redo : undo)(this.editor.state, (tr) => { made = tr; view.dispatch(tr.scrollIntoView()); });
    while (this.value === value && !(made && (draftPictureMoves(made).length || besideAfter(made))) && move());
    // The cursor stays in a label only while the steps are about its words, and goes back to the text when the label does.
    const still = label && this.shown.find(({ dom }) => dom === label.dom); if (used && (!still || said === this.wordsOf(still))) this.focus();
    if (!forward || !made || this.value === value) return;
    // The cursor stands where it was when this was taken back, but never before what came back.
    const { head } = view.state.selection, changed: Array<{ from: number; to: number }> = [];
    made.mapping.maps.forEach((map, index) => map.forEach((_from, _to, from, to) => { const later = made!.mapping.slice(index + 1); changed.push({ from: later.map(from, -1), to: later.map(to) }); }));
    if (changed[0] && changed.every(({ from }) => head < from)) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(changed[0].to), -1)).scrollIntoView());
  }
  private outOfList(): boolean {
    return this.editor.chain().command(collapseShownMarkdownSource).command(({ commands, tr }) => {
      const item = () => { const { $from } = tr.selection, name = $from.depth > 1 ? $from.node(-1).type.name : null; return name === "listItem" || name === "taskItem" ? name : null; };
      const first = item(); if (!first || tr.selection.$from.parent.content.size && !commands.splitListItem(first)) return false;
      for (let name = item(); name; name = item()) if (!commands.liftListItem(name)) return false;
      return true;
    }).scrollIntoView().run();
  }
  private paste(event: ClipboardEvent): boolean {
    const along = this.readOnly || this.handlers.current.paste(event); if (along === true) return true;
    if (!along.asText && !along.pictures.length && this.linkMarked(plainText(event.clipboardData).trim())) return true;
    const plain = plainText(event.clipboardData), code = this.editor.state.selection.$from.parent.type.spec.code, table = along.asText || code ? null : pastedTableMarkdown(plain, event.clipboardData?.getData("text/html") ?? ""), text = table ?? plain; if (!text) return true;
    if (this.pasteInTable(table ?? this.roomed(text), along.pictures)) return true;
    const at = this.marked(), room = code ? null : this.apart(text, at), { start, end } = room ?? at;
    this.replace(start, end, room?.text ?? this.roomed(text), undefined, along.pictures.length ? [{ pictureIds: along.pictures, joins: true }] : []);
    return true;
  }
  /** An address over marked words makes them its link, as one step. False where they cannot be one, as over a line's end, in a code block, or where they touch a link that is there. */
  private linkMarked(address: string): boolean {
    const { state } = this.editor, { selection, doc } = state, { start, end } = this.marked(), { code } = state.schema.marks, touched = (link: { readonly start: number; readonly end: number }) => link.start < end && link.end > start;
    // The shared function would put a link into a link. An address in code is none.
    if (inlineMarkdownLinks(this.value).some(touched) || !(code && doc.rangeHasMark(selection.from, selection.to, code)) && bareWebAddresses(this.value).some(touched)) return false;
    const linked = selection instanceof TextSelection ? linkSelectedWords(state.tr, address) : null; if (!linked) return false;
    // As one replacement, so that a step forward puts the cursor behind the link again. Nothing leaves the text, so no picture leaves with it.
    const [from, a, b] = difference(doc, linked.doc)!, step = state.tr.replace(from, a, linked.doc.slice(from, b));
    this.run(() => this.dispatch(closeHistory(step.setSelection(TextSelection.create(step.doc, linked.selection.from)).setMeta(SETTLED, true)).scrollIntoView(), true)); this.revealCaret(); return true;
  }
  /** As in T3 Code, a link or an address at the end of what is pasted gets a space after it: it is drawn at once, and typing goes on behind it. */
  private roomed(text: string, at = this.editor.state.selection.from): string {
    const ends = text.endsWith(")") && inlineMarkdownLinks(text).at(-1)?.end === text.length || bareWebAddresses(text).at(-1)?.end === text.length;
    return ends && !this.editor.state.doc.resolve(at).parent.type.spec.code ? `${text} ` : text;
  }
  private copy(event: ClipboardEvent, cut: boolean): boolean {
    const { start, end } = this.marked(), { selection, tr } = this.editor.state; if (start === end || !event.clipboardData) return false;
    event.preventDefault();
    // Out of one cell comes its text, out of several a table of their own.
    const said = selection instanceof CellSelection ? serializeTableCells(selection) : this.table === "cell" ? this.cellText(selection) : undefined;
    if (!this.handlers.current.copy(event, cut, { start, end }, said)) event.clipboardData.setData("text/plain", said ?? this.value.slice(start, end));
    if (cut && !this.readOnly && !this.disabled) { if (said === undefined) this.replace(start, end, ""); else this.dispatch(tr.deleteSelection().scrollIntoView(), true); }
    return true;
  }
  /**
   * VS Code hears every shortcut after this field. So only those that are the message box's own do something here; the editor's others, such
   * as the one for code, are VS Code's Go to File and the like.
   */
  private shortcut(event: KeyboardEvent): boolean {
    // The input method's own, also for the keys of the editor's parts.
    if (event.isComposing) return true;
    if (event.keyCode === 229) return false;
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "a") {
      const { doc, tr } = this.editor.state, table = doc.firstChild?.type.name === "table"; event.preventDefault();
      // VS Code answers a key it hears of with a Select All of its own, late enough to mark the letter typed next.
      event.stopPropagation();
      // One that begins in a cell would be taken back to that cell.
      this.editor.view.dispatch(tr.setSelection(table ? new AllSelection(doc) : TextSelection.create(doc, TextSelection.atStart(doc).from, TextSelection.atEnd(doc).to))); this.everything = this.value === "" ? this.editor.state : undefined; return true;
    }
    const chord = (event.ctrlKey || event.metaKey) && event.key.length === 1;
    if (!chord && event.key !== "Escape") return false;
    if (this.handlers.current.key(event)) event.preventDefault();
    return true;
  }
  private key(view: EditorView, event: KeyboardEvent): boolean {
    if (event.isComposing || event.keyCode === 229) return false;
    if (this.handlers.current.key(event)) return true;
    if ((event.key === "Backspace" || event.key === "Delete") && !this.readOnly) {
      const { from, to } = view.state.selection, empty = this.value === "" && (this.coversAll(from, to) || this.everything === view.state);
      const moves = empty ? this.handlers.current.pictures({ before: "", after: "", everything: true }) : []; if (moves.length) { this.replace(0, 0, "", "keep", moves, true); return true; }
      if (this.coversAll(from, to)) { this.replace(0, this.value.length, ""); return true; } }
    if (event.key === "Enter" && !event.ctrlKey && !event.metaKey && !event.altKey) return this.newLine();
    if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey || !view.state.selection.empty || !event.key.startsWith("Arrow")) return false;
    const { $from } = view.state.selection, back = event.key === "ArrowUp" || event.key === (caretLineDirection(view.state) === "rtl" ? "ArrowRight" : "ArrowLeft"), beside = event.key === "ArrowLeft" || event.key === "ArrowRight";
    const edge = $from.pos === (back ? TextSelection.atStart(view.state.doc) : TextSelection.atEnd(view.state.doc)).from, step = beside || edge ? stepCaretAcrossStyledEdge(view.state, back ? -1 : 1) : null;
    if (step) { view.dispatch(step); return true; }
    const next = back ? $from.nodeBefore : $from.nodeAfter; if (!beside || !next || !isChip(next.type.name)) return false;
    if (!this.readOnly && focusLabelWords(view.nodeDOM(back ? $from.pos - next.nodeSize : $from.pos), back ? "end" : "start")) return true;
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, $from.pos + (back ? -1 : 1) * next.nodeSize)).scrollIntoView()); return true;
  }
  /** Words that come at once, as from a dictation or another program, can hold lines and Markdown: they go in as pasted text does. */
  private insertWords(event: InputEvent): boolean {
    if (event.inputType !== "insertText" || event.isComposing || !event.data || event.data.length < 2) return false;
    event.preventDefault(); if (this.readOnly) return true;
    // The browser can be ahead of the editor's own selection. For all of the text marked from outside, it names the last line alone as its target.
    const marked = this.dom.ownerDocument.getSelection(), [target] = event.getTargetRanges(), { view } = this.editor, range = marked?.rangeCount && !marked.isCollapsed ? marked.getRangeAt(0) : target, place = (node: globalThis.Node, offset: number) => this.dom.contains(node) ? view.posAtDOM(node, offset) : null;
    const from = range ? place(range.startContainer, range.startOffset) : null, to = range ? place(range.endContainer, range.endOffset) : null;
    const { start, end } = from === null || to === null ? this.marked() : this.marked(from, to);
    this.replace(start, end, this.fit(start, end, event.data.replace(/\r\n?/g, "\n"))); return true;
  }
  /** What is marked. From the first letter to the last it is the whole message, with the list or the heading it begins with. */
  private marked(from = this.editor.state.selection.from, to = this.editor.state.selection.to): TextRange {
    if (this.coversAll(from, to)) return { start: 0, end: this.value.length };
    const start = this.toMarkdown(from); return { start, end: Math.max(start, this.toMarkdown(to)) };
  }
  private coversAll(from: number, to: number): boolean { const { doc } = this.editor.state; return from !== to && from <= TextSelection.atStart(doc).from && to >= TextSelection.atEnd(doc).to; }
  /** Typing a bracket or a quotation mark over marked text puts it round that text. */
  private surround(view: EditorView, from: number, to: number, text: string): boolean {
    const closer = CLOSERS[text], { selection, doc } = view.state;
    if (!closer && !view.composing && !this.readOnly && !selection.empty && this.coversAll(from, to)) { this.replace(0, this.value.length, text); return true; }
    if (!closer || view.composing || this.readOnly || !(selection instanceof TextSelection) || selection.empty || selection.from !== from || selection.to !== to) return false;
    let special = false;
    doc.nodesBetween(from, to, (node) => { if (node.isInline && !node.isText || node.isText && node.marks.some((mark) => mark.type.name !== MARKDOWN_SOURCE_MARK)) special = true; return !special; });
    if (special) return false;
    const marked = surroundSelectionWithMark(view.state, from, to, text); if (marked) { view.dispatch(marked); return true; }
    const tr = view.state.tr.insertText(closer, to).insertText(text, from);
    view.dispatch(tr.setSelection(TextSelection.create(tr.doc, from + text.length, to + text.length))); return true;
  }
}
/** The place in a text whose lists got other numbers: they stand first in their line, so it is as far from the line's end as it was. */
function sameInLine(before: string, after: string, at: number): number {
  const line = before.slice(0, at).split("\n").length - 1, was = before.split("\n"), is = after.split("\n"); if (was.length !== is.length) return at;
  const begun = (lines: ReadonlyArray<string>) => lines.slice(0, line).reduce((sum, { length }) => sum + length + 1, 0), fromEnd = was[line]!.length - (at - begun(was));
  return begun(is) + Math.max(0, is[line]!.length - fromEnd);
}
const plainText = (data: DataTransfer | null): string => (data?.getData("text/plain") ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");

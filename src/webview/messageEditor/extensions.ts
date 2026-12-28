/** The nodes, marks and typing rules of the message box, as in T3 Code's `ComposerPromptEditorTiptap.tsx`. What they share comes from its packages. */
import { Extension, InputRule, Node, wrappingInputRule, type Extensions, type NodeViewRenderer } from "@tiptap/core";
import { history } from "@tiptap/pm/history";
import type { Node as DocumentNode, NodeType, ResolvedPos } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { ComposerLinkExtension } from "@t3tools/client-runtime/composer-editor/links";
import { ComposerListNumbersExtension, hasNewListNumbers } from "@t3tools/client-runtime/composer-editor/list-numbers";
import { ComposerMarkdownSourceExtension } from "@t3tools/client-runtime/composer-editor/markdown-source";
import { ComposerBlockExtensions, ComposerBoldExtension, ComposerCodeBlockExtension, ComposerCodeExtension, ComposerItalicExtension, ComposerListExtensions, ComposerStrikeExtension, ComposerTaskItemExtension, ComposerTaskListExtension, convertBulletItemToTask, joinCompatibleLists } from "@t3tools/client-runtime/composer-editor/rich-text-doc";
import { ComposerTableExtensions } from "@t3tools/client-runtime/composer-editor/tables";
import { ComposerTextDirectionExtension } from "@t3tools/client-runtime/composer-editor/text-direction";
import { groupUndoByChangeKind, markAsCompositionReplace, type ComposerChangeKind } from "@t3tools/client-runtime/composer-editor/undo-grouping";
import { REFERENCE_NODE } from "../../shared/messageDocument";
import { codeBlock } from "./codeBlock";
import { tableView } from "./table";

/** Things that stand for something else and work only whole. */
const CHIPS: Record<string, Record<string, unknown>> = {
  "composer-mention": { path: "", source: "" }, "composer-secret": { name: "", source: "" }, "composer-skill": { skillName: "", skillLabel: "", skillDescription: null },
  "composer-model": { instanceId: "", model: "", source: "" }, "composer-citation": { citation: null, source: "", citeKey: "" }, [REFERENCE_NODE]: { kind: "", contextId: "", label: "", source: "" },
};
export const isChip = (name: string): boolean => name in CHIPS;
const chips = (view: NodeViewRenderer) => Object.entries(CHIPS).map(([name, attributes]) => Node.create({
  name, group: "inline", inline: true, atom: true, selectable: true,
  addAttributes: () => Object.fromEntries(Object.entries(attributes).map(([key, value]) => [key, { default: value }])),
  renderHTML: ({ node }) => ["span", {}, String(node.attrs.source ?? "")],
  addNodeView: () => view,
}));

const inside = ($pos: ResolvedPos) => $pos.parent.type.name === "paragraph" && $pos.depth === 1;
/** Waits for a character after `- `, so that a task marker gets its own rule before it becomes a bullet. */
const listRule = (find: RegExp, type: "bulletList" | "orderedList") => new InputRule({ find, handler: ({ state, range, match, chain }) => {
  const { marker = "-", space = " ", carried = "" } = match.groups ?? {};
  // A list in a list would be written flat.
  if (!inside(state.doc.resolve(range.from))) return null;
  const command = chain().deleteRange(range).wrapInList(type, type === "orderedList" ? { start: Number.parseInt(marker, 10) || 1 } : {}).updateAttributes("listItem", { marker, space });
  // An item typed right below a list, or above one, is a part of it.
  (carried ? command.insertContent(carried) : command).command(({ tr }) => { const list = tr.selection.$from.before(1); joinCompatibleLists(tr, list + tr.doc.nodeAt(list)!.nodeSize); joinCompatibleLists(tr, list); return true; }).run(); return undefined;
} });
const bulletToTask = new InputRule({ find: /^\[([ xX])\] $/, handler: ({ state, range, match, chain }) => {
  const $from = state.doc.resolve(range.from), item = $from.node(-1);
  if ($from.parent.type.name !== "paragraph" || item?.type.name !== "listItem" || !["-", "*", "+"].includes(String(item.attrs.marker))) return null;
  chain().command(({ tr }) => { convertBulletItemToTask(tr, range.from, range.to, match[1]!.toLowerCase() === "x"); return true; }).run(); return undefined;
} });
const taskRule = (type: NodeType) => {
  const rule = wrappingInputRule({ find: /^- \[([ xX])\] $/, type, getAttributes: (match) => ({ checked: match[1]?.toLowerCase() === "x" }) });
  return new InputRule({ find: rule.find, handler: (props) => props.state.doc.resolve(props.range.from).depth === 1 ? rule.handler(props) : null });
};
const quoteRule = new InputRule({ find: /^>(\s)$/, handler: ({ state, range, match, chain }) => {
  if (!inside(state.doc.resolve(range.from))) return null;
  chain().deleteRange(range).wrapIn("blockquote", { prefix: `>${match[1] ?? " "}` }).run(); return undefined;
} });
/** `***` and `___` wait for a space, as they can begin bold text. */
const ruleRule = new InputRule({ find: /^(---|\*\*\*|___)\s?$/, handler: ({ state, range, match, chain }) => {
  const source = match[0] ?? "---"; if (!source.startsWith("---") && !/\s$/.test(source) || !inside(state.doc.resolve(range.from))) return null;
  chain().deleteRange(range).setHorizontalRule().command(({ tr }) => {
    const { $from } = tr.selection, index = $from.index(0) - 1; if (index < 0) return true;
    const at = $from.posAtIndex(index, 0), rule = tr.doc.nodeAt(at);
    if (rule?.type.name === "horizontalRule") tr.setNodeMarkup(at, undefined, { ...rule.attrs, source });
    return true;
  }).run(); return undefined;
} });
const headingRule = new InputRule({ find: /^(#{1,6})(\s)$/, handler: ({ state, range, match, chain }) => {
  if (!inside(state.doc.resolve(range.from))) return null;
  chain().deleteRange(range).setNode("heading", { level: match[1]!.length, space: match[2] ?? " " }).run(); return undefined;
} });
const RULES: Record<string, () => InputRule[]> = {
  blockquote: () => [quoteRule], horizontalRule: () => [ruleRule], heading: () => [headingRule],
  bulletList: () => [listRule(/^(?<marker>[*+])(?<space>\s)$/, "bulletList"), listRule(/^(?<marker>-)(?<space>[ \t]+)(?<carried>[^\s[])$/, "bulletList")],
  orderedList: () => [listRule(/^(?<marker>\d{1,9}[.)])(?<space>\s)$/, "orderedList")],
};

/** Marks an edit whose document is right as it is. */
export const EXACT = "message-exact";
/** Marks an edit that says itself what goes with it. */
export const SETTLED = "message-pictures-settled";
/** Marks what an input method takes out only to write in its place. */
export const WRITTEN_OVER = "message-written-over";
/** The lists look after every edit for lines that could be list items. One that was left plain on purpose, or the text would change, stays so. */
const leaveExact = (plugin: Plugin): Plugin => {
  const look = plugin.spec.appendTransaction; if (!look || !(plugin as unknown as { readonly key: string }).key.startsWith("composerListNormalization")) return plugin;
  const own: Plugin = new Plugin({ ...plugin.spec, appendTransaction(transactions, before, state) {
    if (!transactions.some((tr) => tr.getMeta(EXACT))) return look.call(own, transactions, before, state);
    (own.getState(state) as Set<number>).clear(); return null;
  } });
  return own;
};

/** Only what the user does to a list moves its numbers. A text that is put back, or comes from elsewhere, keeps those it has. */
const forUserOnly = (plugin: Plugin): Plugin => {
  const look = plugin.spec.appendTransaction!;
  const own: Plugin = new Plugin({ ...plugin.spec, appendTransaction: (transactions, before, state) => transactions.some((tr) => tr.getMeta(SETTLED)) ? null : look.call(own, transactions, before, state) });
  return own;
};

const RIGHT_TO_LEFT = /[\u0590-\u08ff\u200f\u202b\u202e\u2067\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u, directed = new WeakMap<DocumentNode, boolean>();
/** The direction of each line is worked out only in a text that has right-to-left letters. Marking every line of a very long message takes longer than all else a key does. */
const onlyWhereNeeded = (plugin: Plugin): Plugin => {
  const { decorations, attributes } = plugin.props; if (!decorations) return plugin;
  const needed = ({ doc }: EditorState) => { let known = directed.get(doc); if (known === undefined) directed.set(doc, known = RIGHT_TO_LEFT.test(doc.textContent)); return known; };
  const own: Plugin = new Plugin({ ...plugin.spec, props: { ...plugin.props,
    decorations: (state) => needed(state) ? decorations.call(own, state) : null,
    ...(typeof attributes === "function" ? { attributes: (state: EditorState) => needed(state) ? attributes.call(own, state) : {} } : {}) } });
  return own;
};
const marked = new PluginKey<DecorationSet>("message-chips-marked");
/** Chips in marked text say so themselves: the browser draws nothing over them. */
function markedChips({ doc, selection }: EditorState): DecorationSet {
  if (selection.empty) return DecorationSet.empty;
  const found: Decoration[] = [];
  doc.nodesBetween(selection.from, selection.to, (node, at) => { if (!isChip(node.type.name)) return true; found.push(Decoration.node(at, at + node.nodeSize, { class: "marked" })); return false; });
  return DecorationSet.create(doc, found);
}
const MarkedChips = Extension.create({ name: "message-marked-chips", addProseMirrorPlugins: () => [new Plugin<DecorationSet>({
  key: marked, state: { init: (_, state) => markedChips(state), apply: (tr, old, _, state) => tr.docChanged || tr.selectionSet ? markedChips(state) : old },
  props: { decorations: (state) => marked.getState(state), handleDOMEvents: {
    // An input method leaves a marked range alone that ends at a chip.
    compositionstart: (view) => { if (marked.getState(view.state)?.find().length) view.dispatch(markAsCompositionReplace(view.state.tr.deleteSelection()).setMeta(WRITTEN_OVER, true)); return false; },
  } },
})] });
/** Every key is a step of its own, as in the text fields of the browser before; what an input method writes as one word is one. A delay of 0 would mean the default. */
const History = Extension.create({ name: "message-history", addProseMirrorPlugins: () => [history({ depth: 1000, newGroupDelay: -1 })] });
/** `join`: says what else goes into a step, before the history has it. */
const grouping = (join: (transaction: Transaction) => void) => Extension.create<Record<string, never>, { previous: ComposerChangeKind | null }>({
  name: "message-undo-grouping", addStorage: () => ({ previous: null }),
  dispatchTransaction({ transaction, next }) { join(transaction); this.storage.previous = groupUndoByChangeKind(transaction, this.storage.previous); next(transaction); if (hasNewListNumbers(this.editor.state)) this.storage.previous = "other"; },
});

export const messageExtensions = (view: NodeViewRenderer, join: (transaction: Transaction) => void): Extensions => [
  Node.create({ name: "doc", topNode: true, content: "block+" }), Node.create({ name: "text", group: "inline" }),
  Node.create({ name: "paragraph", group: "block", content: "inline*", selectable: false, priority: 1000, renderHTML: () => ["p", 0], parseHTML: () => [{ tag: "p" }] }),
  History, grouping(join), ComposerTextDirectionExtension.extend({ addProseMirrorPlugins() { return (this.parent?.() ?? []).map(onlyWhereNeeded); } }), ...chips(view), MarkedChips,
  ComposerMarkdownSourceExtension, ComposerLinkExtension, ComposerItalicExtension, ComposerBoldExtension, ComposerStrikeExtension, ComposerCodeExtension,
  // A fence becomes a block with Enter; the rule of its own would nest one in a list, which cannot be written.
  ComposerCodeBlockExtension.extend({ addInputRules: () => [], addNodeView: () => codeBlock }),
  ...[...ComposerBlockExtensions, ...ComposerListExtensions].map((extension) => extension.extend({ addProseMirrorPlugins() { return (this.parent?.() ?? []).map(leaveExact); }, ...(extension.name in RULES ? { addInputRules: RULES[extension.name]! } : {}) })),
  // Only the cells of a table have breaks; elsewhere a line is a paragraph.
  Node.create({ name: "hardBreak", group: "inline", inline: true, selectable: false, renderHTML: () => ["br"], renderText: () => "\n" }),
  ...ComposerTableExtensions.map((extension) => extension.name === "table" ? extension.extend({ addNodeView: () => tableView }) : extension),
  ComposerListNumbersExtension.extend({ addProseMirrorPlugins() { return (this.parent?.() ?? []).map(forUserOnly); } }),
  ComposerTaskListExtension, ComposerTaskItemExtension.extend({ addInputRules() { return [taskRule(this.type), bulletToTask]; } }),
];

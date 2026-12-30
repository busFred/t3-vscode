import { bareWebAddresses, inlineMarkdownLinks } from "@t3tools/shared/inlineLinks";
import { type CommandProps, type Editor, Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import {
  type EditorState,
  Plugin,
  PluginKey,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

import { collapseShownMarkdownSource } from "./markdownSource.ts";
import { flatToPm, markdownToFlat, serializeEditorDoc } from "./richTextDoc.ts";

// A link stays Markdown text in the document, and a bare address stays itself. It is drawn as its
// label until the caret touches it, so undo, copy and the sent prompt never see the difference.

export interface ComposerLink {
  readonly label: string;
  readonly destination: string;
}

interface DrawnLink extends ComposerLink {
  readonly id: number;
}

interface PlacedLink extends ComposerLink {
  readonly from: number;
  readonly to: number;
}

/** The elements that stand for links, which the app fills. */
export class ComposerLinkElements {
  #links: ReadonlyMap<HTMLElement, DrawnLink> = new Map();
  #lastId = 0;
  readonly #listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };
  readonly read = () => this.#links;

  add(element: HTMLElement, link: ComposerLink) {
    this.#set(new Map(this.#links).set(element, { ...link, id: (this.#lastId += 1) }));
  }
  remove(element: HTMLElement) {
    const links = new Map(this.#links);
    links.delete(element);
    this.#set(links);
  }
  #set(links: ReadonlyMap<HTMLElement, DrawnLink>) {
    this.#links = links;
    for (const listener of this.#listeners) listener();
  }
}

type BlockLink = Omit<PlacedLink, "from" | "to"> & { readonly start: number; readonly end: number };
const NO_LINKS: ReadonlyArray<BlockLink> = [];
// Blocks a change did not touch keep their node, so typing parses one line again.
const linksByBlock = new WeakMap<ProseMirrorNode, ReadonlyArray<BlockLink>>();

function blockLinks(block: ProseMirrorNode): ReadonlyArray<BlockLink> {
  const known = linksByBlock.get(block);
  if (known) return known;
  const links = /\]\(|:\/\//.test(block.textContent) ? parseBlockLinks(block) : NO_LINKS;
  linksByBlock.set(block, links);
  return links;
}

// Drawn emphasis has no delimiters left in the document, and an address can hold some. So the
// Markdown is parsed, not what the block shows.
function parseBlockLinks(block: ProseMirrorNode): ReadonlyArray<BlockLink> {
  const doc = block.type.schema.topNodeType.create(null, block);
  const map = serializeEditorDoc(doc);
  const place = (offset: number) => flatToPm(map, markdownToFlat(map, offset));
  const written = inlineMarkdownLinks(map.value);
  const bare = bareWebAddresses(map.value).flatMap(({ start, end }) => {
    if (written.some((link) => start < link.end && end > link.start)) return [];
    const destination = map.value.slice(start, end);
    return [{ start, end, labelStart: start, labelEnd: end, label: destination, destination }];
  });
  const links = [...written, ...bare].sort((a, b) => a.start - b.start);
  return links.flatMap((link) => {
    const from = place(link.start);
    const to = place(link.end);
    // A chip is written as a link too, and an address in code is code.
    let isText = true;
    doc.nodesBetween(from, to, (node) => {
      if (node.isLeaf && !node.isText) isText = false;
      if (bare.includes(link) && node.marks.some((mark) => mark.type.name === "code"))
        isText = false;
    });
    if (!isText) return [];
    const words = doc.textBetween(place(link.labelStart), place(link.labelEnd));
    const isPlain = words === map.value.slice(link.labelStart, link.labelEnd);
    return [
      {
        start: from - 1,
        end: to - 1,
        label: isPlain ? link.label : words.trim(),
        destination: link.destination,
      },
    ];
  });
}

function placedLinks(doc: ProseMirrorNode): PlacedLink[] {
  const placed: PlacedLink[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (node.type.spec.code) return false;
    for (const { start, end, label, destination } of blockLinks(node)) {
      placed.push({ label, destination, from: pos + 1 + start, to: pos + 1 + end });
    }
    return false;
  });
  return placed;
}

/** Makes the selected words the words of a link to `address`; null where they can't be. */
export function linkSelectedWords(tr: Transaction, address: string): Transaction | null {
  const [web] = bareWebAddresses(address);
  if (web?.start !== 0 || web.end !== address.length || tr.selection.empty) return null;
  collapseShownMarkdownSource({ tr } as CommandProps);
  const { from, to, $from, $to } = tr.selection;
  if (!$from.sameParent($to) || $from.parent.type.spec.code) return null;
  const words = tr.doc.textBetween(from, to, "\n", "\n");
  const target = /[()]/.test(address) ? `<${address}>` : address;
  const [link] = inlineMarkdownLinks(`[${words}](${target})`);
  if (words.includes("\n") || bareWebAddresses(words).length > 0 || link?.label !== words.trim())
    return null;
  // Brackets inside emphasis that ends between them would break both.
  const first = tr.doc.resolve(from).nodeAfter?.marks ?? [];
  const last = tr.doc.resolve(to).nodeBefore?.marks ?? [];
  const marks = first.filter((mark) => mark.type.name !== "code" && mark.isInSet(last));
  const text = (value: string) => tr.doc.type.schema.text(value, marks);
  const after = $to.parent.textBetween($to.parentOffset, $to.parent.content.size, "", "\uFFFC");
  tr.insert(to, text(`](${target})`)).insert(from, text("["));
  // One past the link, where it is drawn as its words at once.
  const end = to + target.length + 4;
  if (!after) tr.insert(end, tr.doc.type.schema.text(" "));
  return tr.setSelection(TextSelection.create(tr.doc, end + 1));
}

interface LinkState {
  /** Where a link shows its Markdown. */
  readonly open: ReadonlyArray<number>;
  readonly decorations: DecorationSet;
}

const linksKey = new PluginKey<LinkState>("composer-links");

function linkState(
  { doc, selection }: EditorState,
  {
    focused,
    held,
    wasOpen,
  }: { focused: boolean; held: boolean; wasOpen: (from: number) => boolean },
  elements: ComposerLinkElements,
): LinkState {
  const open: number[] = [];
  const decorations: Decoration[] = [];
  for (const { from, to, label, destination } of placedLinks(doc)) {
    const touched = selection.from <= to && selection.to >= from;
    // Showing the Markdown moves the text, so not under a held mouse and not for a marked range.
    if (focused && touched && (wasOpen(from) || (selection.empty && !held))) {
      open.push(from);
      continue;
    }
    const selected = !selection.empty && selection.from <= from && selection.to >= to;
    decorations.push(
      Decoration.widget(
        from,
        (view) => {
          const element = view.dom.ownerDocument.createElement("span");
          element.className = selected ? "select-none composer-chip-range-selected" : "select-none";
          element.contentEditable = "false";
          elements.add(element, { label, destination });
          return element;
        },
        {
          key: JSON.stringify([selected, label, destination]),
          side: 1,
          ignoreSelection: true,
          stopEvent: () => true,
          destroy: (element) => elements.remove(element as HTMLElement),
        },
      ),
      Decoration.inline(from, to, { class: "composer-link-source" }),
    );
  }
  return { open, decorations: DecorationSet.create(doc, decorations) };
}

/** Where the caret goes to edit the Markdown of a drawn link. */
export function composerLinkPosition(view: EditorView, element: HTMLElement): number | null {
  if (!view.dom.contains(element)) return null;
  const at = view.posAtDOM(element, 0);
  const link = placedLinks(view.state.doc).find(({ from }) => from === at);
  return link ? link.from + 1 : null;
}

const elementsByEditor = new WeakMap<Editor, ComposerLinkElements>();

export function composerLinkElements(editor: Editor): ComposerLinkElements {
  let elements = elementsByEditor.get(editor);
  if (!elements) elementsByEditor.set(editor, (elements = new ComposerLinkElements()));
  return elements;
}

export const ComposerLinkExtension = Extension.create({
  name: "composerLinks",
  addProseMirrorPlugins() {
    const elements = composerLinkElements(this.editor);
    let held = false;
    // Not in the state: switching drafts replaces that while the keyboard stays.
    let focused = false;
    const setFocus = (view: EditorView, next: boolean) => {
      focused = next;
      view.dispatch(view.state.tr.setMeta(linksKey, true).setMeta("addToHistory", false));
      return false;
    };
    return [
      new Plugin<LinkState>({
        key: linksKey,
        state: {
          init: (_, state) => linkState(state, { focused, held, wasOpen: () => false }, elements),
          apply(tr, old, _, state) {
            if (!tr.docChanged && !tr.selectionSet && !tr.getMeta(linksKey)) return old;
            const open = new Set(old.open.map((from) => tr.mapping.map(from)));
            return linkState(state, { focused, held, wasOpen: (from) => open.has(from) }, elements);
          },
        },
        props: {
          decorations: (state) => linksKey.getState(state)?.decorations,
          handleDOMEvents: {
            focus: (view) => setFocus(view, true),
            blur: (view) => setFocus(view, false),
            mousedown: (_, event) => {
              held = event.button === 0;
              return false;
            },
          },
        },
        view(view) {
          const target = view.dom.ownerDocument.defaultView ?? view.dom.ownerDocument;
          const release = () => {
            if (!held) return;
            held = false;
            setFocus(view, view.hasFocus());
          };
          const events = ["mouseup", "dragstart", "contextmenu"];
          for (const type of events) target.addEventListener(type, release);
          return {
            destroy() {
              for (const type of events) target.removeEventListener(type, release);
            },
          };
        },
      }),
    ];
  },
});

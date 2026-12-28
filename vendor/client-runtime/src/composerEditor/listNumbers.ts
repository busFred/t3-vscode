import { combineTransactionSteps, Extension } from "@tiptap/core";
import { closeHistory, isHistoryTransaction } from "@tiptap/pm/history";
import type { Node as ProseMirrorNode, ResolvedPos } from "@tiptap/pm/model";
import { type EditorState, Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import type { Mappable } from "@tiptap/pm/transform";

import { LIST_NODE_NAMES, setItemMarker } from "./richTextDoc.ts";

const MAX_LIST_NUMBER = 999_999_999;

interface NumberedItem {
  readonly pos: number;
  readonly node: ProseMirrorNode;
  readonly number: number;
  readonly list: NumberedList;
  readonly index: number;
}

interface NumberedList {
  readonly pos: number;
  readonly items: NumberedItem[];
  /** The numbered list before it in the same text or list item, with the same `.` or `)`. */
  readonly above: NumberedList | undefined;
}

const markerOf = (item: ProseMirrorNode) => String(item.attrs.marker);

function numberedLists(doc: ProseMirrorNode): NumberedList[] {
  const lists: NumberedList[] = [];
  const visit = (parent: ProseMirrorNode, start: number) => {
    const last = new Map<string, NumberedList>();
    parent.forEach((child, offset) => {
      if (!LIST_NODE_NAMES.has(child.type.name)) return;
      const pos = start + offset;
      if (child.type.name === "orderedList" && child.firstChild) {
        const delimiter = markerOf(child.firstChild).slice(-1);
        const list: NumberedList = { pos, items: [], above: last.get(delimiter) };
        child.forEach((node, itemOffset, index) => {
          const number = Number.parseInt(markerOf(node), 10);
          list.items.push({ pos: pos + 1 + itemOffset, node, number, list, index });
        });
        last.set(delimiter, list);
        lists.push(list);
      }
      child.forEach((item, itemOffset) => visit(item, pos + itemOffset + 2));
    });
  };
  visit(doc, 0);
  return lists;
}

const itemAbove = ({ list, index }: NumberedItem) =>
  index > 0 ? list.items[index - 1] : list.above?.items.at(-1);

/** The item whose number this one goes on from. One that does not was set by the user, and stays. */
function followedItem(item: NumberedItem): NumberedItem | undefined {
  const above = itemAbove(item);
  return above && item.number === above.number + 1 ? above : undefined;
}

const numbersOf = (lists: NumberedList[]) =>
  lists.map(({ items }) => items.map(({ number }) => number).join()).join(";");

/**
 * Closes the holes a change of the text left in numbered lists: items that went on from the one
 * above still do, and a list that lost its first items starts where it did.
 */
function closeNumberGaps(
  tr: Transaction,
  before: ProseMirrorNode,
  mapping: Mappable,
  options: { rebuilt?: boolean; fixedItem?: number } = {},
): void {
  const old = numberedLists(before);
  const now = numberedLists(tr.doc);
  if (old.length === 0 || now.length === 0) return;
  if (options.fixedItem === undefined && numbersOf(old) === numbersOf(now)) return;

  const textStart = ({ pos }: NumberedItem) => pos + 2;
  const byTextStart = new Map(
    now.flatMap(({ items }) => items.map((item) => [textStart(item), item])),
  );
  const origins = new Map<NumberedItem, NumberedItem>();
  const kept = new Map<NumberedItem, NumberedItem>();
  const pair = (from: NumberedItem, to: NumberedItem) => {
    origins.set(to, from);
    kept.set(from, to);
  };
  for (const item of old.flatMap(({ items }) => items)) {
    const { pos, deletedAcross } = mapping.mapResult(textStart(item), -1);
    const target = deletedAcross ? undefined : byTextStart.get(pos);
    if (target && !origins.has(target)) pair(item, target);
  }
  if (options.rebuilt) {
    let from = 0;
    const lost = old.flatMap(({ items }) => items).filter((item) => !kept.has(item));
    for (const item of now.flatMap(({ items }) => items)) {
      if (origins.has(item)) continue;
      const index = lost.findIndex(({ node }, at) => at >= from && node.eq(item.node));
      if (index < 0) continue;
      pair(lost[index]!, item);
      from = index + 1;
    }
  }

  const numbers = new Map<NumberedItem, number>();
  const firstNumber = (item: NumberedItem, followed: NumberedItem): number => {
    let number = item.number;
    for (let above: NumberedItem | undefined = followed; above; above = followedItem(above)) {
      const list = kept.get(above)?.list;
      const last = list && list !== item.list ? numbers.get(list.items.at(-1)!) : undefined;
      if (last !== undefined) return last + 1;
      number = above.number;
    }
    return number;
  };
  for (const { items } of now) {
    for (const [index, item] of items.entries()) {
      const origin = item.pos === options.fixedItem ? undefined : origins.get(item);
      const followed = origin && followedItem(origin);
      if (!followed) numbers.set(item, item.number);
      else if (index > 0) numbers.set(item, numbers.get(items[index - 1]!)! + 1);
      else numbers.set(item, firstNumber(item, followed));
    }
  }
  for (const [item, number] of numbers) {
    if (number !== item.number) setItemNumber(tr, item, number);
  }
}

function setItemNumber(tr: Transaction, { pos, list, index }: NumberedItem, number: number): void {
  if (number > MAX_LIST_NUMBER) return;
  const item = tr.doc.nodeAt(pos)!;
  const marker = markerOf(item);
  const digits = marker.startsWith("0") ? marker.length - 1 : 0;
  setItemMarker(tr, pos, item, `${String(number).padStart(digits, "0")}${marker.slice(-1)}`);
  if (index === 0) {
    const { attrs } = tr.doc.nodeAt(list.pos)!;
    tr.setNodeMarkup(list.pos, undefined, { ...attrs, start: number || 1 });
  }
}

const LISTS_REBUILT_META = "composerListsRebuilt";
const NUMBERS_SET_META = "composerListNumbersSet";

/** For a change that writes its lines anew, so that their numbers can still be followed. */
export const markListsRebuilt = (tr: Transaction): Transaction =>
  tr.setMeta(LISTS_REBUILT_META, true);

const newNumbersKey = new PluginKey<boolean>("composerListNumbers");

/** Whether the last change also gave items new numbers. */
export const hasNewListNumbers = (state: EditorState): boolean =>
  newNumbersKey.getState(state) === true;

/** Numbers follow a change of the list in an undo step of their own, so one undo takes only them back. */
export const ComposerListNumbersExtension = Extension.create({
  name: "composer-list-numbers",
  addProseMirrorPlugins() {
    return [
      new Plugin<boolean>({
        key: newNumbersKey,
        state: {
          init: () => false,
          apply: (tr, value) => tr.getMeta(newNumbersKey) === true || (value && !tr.docChanged),
        },
        appendTransaction: (transactions, oldState, state) => {
          if (!transactions.some((tr) => tr.docChanged) || this.editor.view.composing) return null;
          if (
            transactions.some(
              (tr) =>
                isHistoryTransaction(tr) ||
                tr.getMeta(NUMBERS_SET_META) ||
                tr.getMeta("composition") !== undefined,
            )
          ) {
            return null;
          }
          const { mapping } = combineTransactionSteps(oldState.doc, [...transactions]);
          const { tr } = state;
          closeNumberGaps(tr, oldState.doc, mapping, {
            rebuilt: transactions.some((entry) => entry.getMeta(LISTS_REBUILT_META)),
          });
          return tr.docChanged ? closeHistory(tr).setMeta(newNumbersKey, true) : null;
        },
      }),
    ];
  },
});

export interface ListNumberPlace {
  readonly itemPos: number;
  readonly number: number;
  /** The number that goes on from the item or list above. Null with none above. */
  readonly nextNumber: number | null;
}

/** The numbered item around a position, unless a list without numbers stands between. */
export function listNumberAt($pos: ResolvedPos): ListNumberPlace | null {
  for (let depth = $pos.depth; depth > 1; depth -= 1) {
    if (!LIST_NODE_NAMES.has($pos.node(depth - 1).type.name)) continue;
    const pos = $pos.before(depth);
    const item = numberedLists($pos.doc)
      .flatMap(({ items }) => items)
      .find((candidate) => candidate.pos === pos);
    if (!item) return null;
    const above = itemAbove(item);
    return { itemPos: pos, number: item.number, nextNumber: above ? above.number + 1 : null };
  }
  return null;
}

/** Gives an item a number of its own. What went on from it goes on from the new one. */
export function setListNumber(state: EditorState, itemPos: number, number: number): Transaction {
  const { tr } = state;
  const item = numberedLists(state.doc)
    .flatMap(({ items }) => items)
    .find(({ pos }) => pos === itemPos);
  if (!item || item.number === number) return tr;
  setItemNumber(tr, item, number);
  closeNumberGaps(tr, state.doc, tr.mapping, { fixedItem: itemPos });
  return tr.setMeta(NUMBERS_SET_META, true);
}

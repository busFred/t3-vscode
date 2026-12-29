interface Place { readonly element: HTMLElement; readonly at: number }
/** Runs a change that splits the text of elements into other nodes but keeps every character, and puts what was selected or marked in it back. */
export function keepRanges(elements: readonly HTMLElement[], change: () => void): void {
  const offsetOf = (node: Node, offset: number): Place | null => {
    const element = elements.find((element) => element.contains(node)); if (!element) return null;
    const before = document.createRange(); before.setStart(element, 0); before.setEnd(node, offset);
    return { element, at: before.toString().length };
  };
  const selection = window.getSelection();
  const selected = selection && !selection.isCollapsed && selection.anchorNode && selection.focusNode
    ? { anchor: selection.anchorNode, anchorOffset: selection.anchorOffset, focus: selection.focusNode, focusOffset: selection.focusOffset, isBackwards: selection.getRangeAt(0).startContainer !== selection.anchorNode || selection.getRangeAt(0).startOffset !== selection.anchorOffset, anchorAt: offsetOf(selection.anchorNode, selection.anchorOffset), focusAt: offsetOf(selection.focusNode, selection.focusOffset) } : null;
  const marked = ["t3-assistant-citation", "t3-citation-comment"].flatMap((name) => [...(CSS.highlights?.get(name) ?? [])]).flatMap((range) => {
    if (!(range instanceof Range)) return [];
    const start = offsetOf(range.startContainer, range.startOffset), end = offsetOf(range.endContainer, range.endOffset);
    return start === null && end === null ? [] : [{ range, start, end, startAt: [range.startContainer, range.startOffset] as const, endAt: [range.endContainer, range.endOffset] as const }];
  });
  change();
  if (!marked.length && (!selected || (selected.anchorAt === null && selected.focusAt === null))) return;
  /** At a seam the start belongs to the following text and the end to the one before it. */
  const place = ({ element, at }: Place, end: boolean): readonly [Node, number] => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT); let passed = 0, last: Text | null = null;
    while (walker.nextNode()) {
      last = walker.currentNode as Text;
      if (end ? at <= passed + last.length : at < passed + last.length) return [last, at - passed];
      passed += last.length;
    }
    return last ? [last, last.length] : [element, 0];
  };
  for (const { range, start, end, startAt, endAt } of marked) {
    range.setStart(...(start === null ? startAt : place(start, false))); range.setEnd(...(end === null ? endAt : place(end, true)));
  }
  if (selection && selected && (selected.anchorAt !== null || selected.focusAt !== null)) {
    const { anchorAt, focusAt, isBackwards } = selected;
    selection.setBaseAndExtent(...(anchorAt === null ? [selected.anchor, selected.anchorOffset] as const : place(anchorAt, isBackwards)), ...(focusAt === null ? [selected.focus, selected.focusOffset] as const : place(focusAt, !isBackwards)));
  }
}

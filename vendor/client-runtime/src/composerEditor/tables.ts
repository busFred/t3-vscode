import { type Editor, Node } from "@tiptap/core";
import { Fragment, type Node as ProseMirrorNode, type ResolvedPos } from "@tiptap/pm/model";
import {
  type EditorState,
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import {
  __insertCells as insertCells,
  __pastedCells as pastedCells,
  CellSelection,
  selectedRect,
  tableEditing,
} from "@tiptap/pm/tables";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

import { collapseShownMarkdownSource } from "./markdownSource.ts";
import { type buildTiptapContent, serializeEditorDoc } from "./richTextDoc.ts";
import { caretLineDirection } from "./textDirection.ts";
import { markChangeKind } from "./undoGrouping.ts";

export interface TableCellPlace {
  readonly tablePos: number;
  readonly row: number;
  readonly column: number;
}

/** The cell around a position. Tables stand only between the lines of the text, never in a list. */
export function tableCellAt($pos: ResolvedPos): TableCellPlace | null {
  if ($pos.depth < 3 || $pos.node(1).type.name !== "table") return null;
  return { tablePos: $pos.before(1), row: $pos.index(1), column: $pos.index(2) };
}

function cellTextStart(doc: ProseMirrorNode, { tablePos, row, column }: TableCellPlace): number {
  const $row = doc.resolve(doc.resolve(tablePos + 1).posAtIndex(row, 1) + 1);
  return $row.posAtIndex(column, 2) + 2;
}

function selectCell(tr: Transaction, place: TableCellPlace): Transaction {
  const table = tr.doc.nodeAt(place.tablePos)!;
  const row = Math.min(place.row, table.childCount - 1);
  const column = Math.min(place.column, table.child(row).childCount - 1);
  const start = cellTextStart(tr.doc, { tablePos: place.tablePos, row, column });
  return markChangeKind(tr, "other")
    .setSelection(TextSelection.create(tr.doc, start))
    .scrollIntoView();
}

const emptyCell = (table: ProseMirrorNode, column: number) =>
  table.type.schema.nodes.tableCell!.createAndFill({
    align: table.firstChild?.maybeChild(column)?.attrs.align ?? null,
  })!;

/** `index` is the place of the new row, from 0 to the number of rows. */
export function addTableRow(tr: Transaction, place: TableCellPlace, index: number): Transaction {
  const table = tr.doc.nodeAt(place.tablePos)!;
  const cells = Array.from({ length: table.firstChild!.childCount }, (_, column) =>
    emptyCell(table, column),
  );
  const row = table.type.schema.nodes.tableRow!.create(null, cells);
  tr.insert(tr.doc.resolve(place.tablePos + 1).posAtIndex(index, 1), row);
  return selectCell(tr, { ...place, row: index });
}

export function addTableColumn(tr: Transaction, place: TableCellPlace, index: number): Transaction {
  const table = tr.doc.nodeAt(place.tablePos)!;
  for (let row = table.childCount - 1; row >= 0; row -= 1) {
    const $row = tr.doc.resolve(tr.doc.resolve(place.tablePos + 1).posAtIndex(row, 1) + 1);
    tr.insert($row.posAtIndex(index, 2), table.type.schema.nodes.tableCell!.createAndFill()!);
  }
  return selectCell(tr, { ...place, column: index });
}

export function removeTable(tr: Transaction, { tablePos }: TableCellPlace): Transaction {
  const end = tablePos + tr.doc.nodeAt(tablePos)!.nodeSize;
  tr.delete(tablePos, end);
  return markChangeKind(tr, "other")
    .setSelection(Selection.near(tr.doc.resolve(tablePos)))
    .scrollIntoView();
}

export function removeTableRow(tr: Transaction, place: TableCellPlace): Transaction {
  const table = tr.doc.nodeAt(place.tablePos)!;
  if (table.childCount === 1) return removeTable(tr, place);
  const start = tr.doc.resolve(place.tablePos + 1).posAtIndex(place.row, 1);
  tr.delete(start, start + table.child(place.row).nodeSize);
  return selectCell(tr, place);
}

export function removeTableColumn(tr: Transaction, place: TableCellPlace): Transaction {
  const table = tr.doc.nodeAt(place.tablePos)!;
  if (table.firstChild!.childCount === 1) return removeTable(tr, place);
  for (let row = table.childCount - 1; row >= 0; row -= 1) {
    const start = cellTextStart(tr.doc, { ...place, row }) - 2;
    tr.delete(start, start + tr.doc.nodeAt(start)!.nodeSize);
  }
  return selectCell(tr, place);
}

const NEW_TABLE_COLUMNS = 3;
const NEW_TABLE_ROWS = 2;

/** Puts an empty table on the line of the caret, or below it when something stands there. */
export function insertTable({ tr, schema, selection }: EditorState): Transaction {
  const { tableCell, tableRow, table } = schema.nodes;
  const cells = Array.from({ length: NEW_TABLE_COLUMNS }, () => tableCell!.createAndFill()!);
  const rows = Array.from({ length: NEW_TABLE_ROWS }, () => tableRow!.create(null, cells));
  const $to = selection.$to;
  const line = $to.depth > 0 ? $to.node(1) : null;
  const isEmptyLine = line?.type.name === "paragraph" && line.content.size === 0;
  const end = $to.depth > 0 ? $to.after(1) : tr.doc.content.size;
  const tablePos = isEmptyLine ? $to.before(1) : end;
  tr.replaceWith(tablePos, end, table!.create(null, rows));
  return selectCell(tr, { tablePos, row: 0, column: 0 });
}

/** The typed head of a table becomes one with Enter behind the line of dashes below it. */
export function convertTypedTable(
  state: EditorState,
  build: (markdown: string) => ReturnType<typeof buildTiptapContent>,
): Transaction | null {
  const { $from, empty } = state.selection;
  if (!empty || $from.depth !== 1 || $from.parentOffset !== $from.parent.content.size) return null;
  const head = state.doc.maybeChild($from.index(0) - 1);
  if (head?.type.name !== "paragraph" || !/^[ \t|:-]+$/.test($from.parent.textContent)) return null;
  const typed = state.doc.type.create(null, Fragment.from([head, $from.parent]));
  const [table, ...rest] = build(serializeEditorDoc(typed).value);
  if (table?.type !== "table" || rest.length > 0) return null;
  const tablePos = $from.before(1) - head.nodeSize;
  const tr = state.tr.replaceWith(tablePos, $from.after(1), state.schema.nodeFromJSON(table));
  return addTableRow(tr, { tablePos, row: 0, column: 0 }, 1);
}

/** Moves the caret out of the table it is in, to the text after it. */
export function selectBelowTable(tr: Transaction): void {
  const { $from } = tr.selection;
  const table = $from.depth > 0 ? $from.node(1) : $from.nodeBefore;
  if (table?.type.name !== "table") return;
  const end = $from.depth > 0 ? $from.after(1) : $from.pos;
  if (!tr.doc.resolve(end).nodeAfter?.isTextblock) {
    tr.insert(end, table.type.schema.nodes.paragraph!.create());
  }
  tr.setSelection(TextSelection.create(tr.doc, end + 1));
}

/** The rows of a copied table go into the cells from the caret on, and the table grows for them. */
export function pasteTableCells(state: EditorState, table: ProseMirrorNode): Transaction {
  const rect = selectedRect(state);
  let { tr } = state;
  insertCells(
    state,
    (transaction) => {
      tr = transaction;
    },
    rect.tableStart,
    rect,
    pastedCells(state.schema.nodes.doc!.create(null, table).slice(0, table.nodeSize))!,
  );
  return tr;
}

export function serializeTableCells(selection: CellSelection): string {
  const { content } = selection.content();
  const { schema } = selection.$anchorCell.doc.type;
  const table =
    content.firstChild?.type.name === "table"
      ? content.firstChild
      : schema.nodes.table!.create(null, content);
  return serializeEditorDoc(schema.nodes.doc!.create(null, table)).value;
}

const isPlainKey = (event: KeyboardEvent) =>
  !event.altKey && !event.metaKey && !event.ctrlKey && !event.isComposing;

/** Keys that mean something else in a table than in the text. True when one of them was it. */
export function handleTableKey(editor: Editor, event: KeyboardEvent): boolean {
  const { state, view } = editor;
  const { selection } = state;
  const place = tableCellAt(selection.$from);
  if (!place || !isPlainKey(event)) return false;
  const table = state.doc.nodeAt(place.tablePos)!;
  const columns = table.firstChild!.childCount;
  if (event.key === "Tab") {
    const next = place.row * columns + place.column + (event.shiftKey ? -1 : 1);
    if (next < 0) return true;
    const row = Math.floor(next / columns);
    const target = { ...place, row, column: next % columns };
    view.dispatch(
      row === table.childCount ? addTableRow(state.tr, target, row) : selectCell(state.tr, target),
    );
    return true;
  }
  if (event.key === "Enter" && selection instanceof CellSelection) {
    const { top, left } = selectedRect(state);
    view.dispatch(selectCell(state.tr, { ...place, row: top, column: left }));
    return true;
  }
  if (!(selection instanceof TextSelection)) return false;
  if (event.key === "Enter") {
    return editor
      .chain()
      .command(collapseShownMarkdownSource)
      .command(({ tr }) => {
        tr.replaceSelectionWith(state.schema.nodes.hardBreak!.create(), false);
        return true;
      })
      .scrollIntoView()
      .run();
  }
  if (event.shiftKey || !selection.empty) return false;
  const isVertical = event.key === "ArrowUp" || event.key === "ArrowDown";
  if (isVertical && view.endOfTextblock(event.key === "ArrowUp" ? "up" : "down")) {
    const row = place.row + (event.key === "ArrowUp" ? -1 : 1);
    if (row >= 0 && row < table.childCount) {
      view.dispatch(selectCell(state.tr, { ...place, row }));
    } else if (row < 0) {
      view.dispatch(caretAboveTable(state, place.tablePos));
    } else {
      const $end = state.doc.resolve(place.tablePos + table.nodeSize);
      view.dispatch(state.tr.setSelection(Selection.near($end)).scrollIntoView());
    }
    return true;
  }
  const backArrow = caretLineDirection(state) === "rtl" ? "ArrowRight" : "ArrowLeft";
  if (
    event.key === backArrow &&
    place.row === 0 &&
    place.column === 0 &&
    selection.$from.parentOffset === 0
  ) {
    view.dispatch(caretAboveTable(state, place.tablePos));
    return true;
  }
  return false;
}

/** Text can go above a table that starts the message: the arrow key makes the line for it. */
function caretAboveTable({ tr, doc, schema }: EditorState, tablePos: number): Transaction {
  if (tablePos === 0) {
    tr.insert(0, schema.nodes.paragraph!.create());
    return tr.setSelection(TextSelection.create(tr.doc, 1)).scrollIntoView();
  }
  return tr.setSelection(Selection.near(doc.resolve(tablePos), -1)).scrollIntoView();
}

const currentTableKey = new PluginKey("composerCurrentTable");

function tableDecorations(state: EditorState): DecorationSet {
  const decorations: Decoration[] = [];
  const current = tableCellAt(state.selection.$from)?.tablePos;
  state.doc.forEach((node, pos) => {
    if (node.type.name !== "table") return;
    if (pos === current) {
      decorations.push(Decoration.node(pos, pos + node.nodeSize, { "data-current-table": "" }));
    }
    let cellPos = pos + 2;
    node.firstChild?.forEach((cell) => {
      decorations.push(
        Decoration.node(cellPos, cellPos + cell.nodeSize, { role: "columnheader", scope: "col" }),
      );
      cellPos += cell.nodeSize;
    });
  });
  return decorations.length > 0
    ? DecorationSet.create(state.doc, decorations)
    : DecorationSet.empty;
}

const TABLE_ROLES: Partial<Record<string, string>> = {
  table: "table",
  tableRow: "row",
  tableCell: "cell",
};

const ComposerTableExtension = Node.create({
  name: "table",
  group: "block",
  content: "tableRow+",
  isolating: true,
  // Tiptap asks this for every node of the schema.
  extendNodeSchema: ({ name }) => (TABLE_ROLES[name] ? { tableRole: TABLE_ROLES[name] } : {}),
  parseHTML: () => [{ tag: "table" }],
  renderHTML: () => ["table", ["tbody", 0]],
  addProseMirrorPlugins() {
    return [
      tableEditing({ allowTableNodeSelection: true }),
      new Plugin({
        key: currentTableKey,
        props: { decorations: tableDecorations },
        // There is always a line below a table to go on writing in.
        appendTransaction: (transactions, _, state) =>
          transactions.some((tr) => tr.docChanged) && state.doc.lastChild?.type.name === "table"
            ? state.tr.insert(state.doc.content.size, state.schema.nodes.paragraph!.create())
            : null,
      }),
    ];
  },
});

const ComposerTableRowExtension = Node.create({
  name: "tableRow",
  content: "tableCell+",
  selectable: false,
  parseHTML: () => [{ tag: "tr" }],
  renderHTML: () => ["tr", 0],
});

const ComposerTableCellExtension = Node.create({
  name: "tableCell",
  content: "paragraph",
  isolating: true,
  selectable: false,
  addAttributes: () => ({
    align: {
      default: null,
      renderHTML: ({ align }) => (align ? { style: `text-align: ${align}` } : {}),
    },
    // Markdown has no merged cells, but the table commands read these.
    colspan: { default: 1, rendered: false },
    rowspan: { default: 1, rendered: false },
    colwidth: { default: null, rendered: false },
  }),
  parseHTML: () => [{ tag: "td" }, { tag: "th" }],
  renderHTML: ({ HTMLAttributes }) => ["td", HTMLAttributes, 0],
});

export const ComposerTableExtensions = [
  ComposerTableExtension,
  ComposerTableRowExtension,
  ComposerTableCellExtension,
];

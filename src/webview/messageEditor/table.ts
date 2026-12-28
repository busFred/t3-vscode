import type { NodeViewRenderer } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { addTableColumn, addTableRow, removeTable, removeTableColumn, removeTableRow, type TableCellPlace } from "@t3tools/client-runtime/composer-editor/tables";

import type { TABLE_COMMANDS } from "../../shared/bridge";

/** What the rows of a right-click on a cell do. */
export const TABLE_ACTIONS: Record<typeof TABLE_COMMANDS[number], (tr: Transaction, place: TableCellPlace) => Transaction> = {
  addRowAbove: (tr, place) => addTableRow(tr, place, place.row), addRowBelow: (tr, place) => addTableRow(tr, place, place.row + 1),
  addColumnLeft: (tr, place) => addTableColumn(tr, place, place.column), addColumnRight: (tr, place) => addTableColumn(tr, place, place.column + 1),
  removeRow: removeTableRow, removeColumn: removeTableColumn, removeTable,
};
/** Lucide's `plus`. */
const PLUS = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg>';

/** A table in the message box. While the cursor is in it, its strips add a column or a row. */
export const tableView: NodeViewRenderer = ({ node, editor, getPos }) => {
  const dom = document.createElement("div"), scroll = document.createElement("div"), table = document.createElement("table"), contentDOM = document.createElement("tbody"); dom.className = "message-table"; scroll.className = "message-table-scroll";
  const strip = (axis: "column" | "row") => {
    const button = document.createElement("button"); button.type = "button"; button.contentEditable = "false"; button.tabIndex = -1; button.dataset.tableAdd = axis; button.title = button.ariaLabel = `Add ${axis}`; button.innerHTML = PLUS;
    // The cursor stays in the table.
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => {
      const tablePos = getPos(), now = tablePos === undefined ? null : editor.state.doc.nodeAt(tablePos); if (!now || !editor.isEditable) return;
      const place = { tablePos: tablePos!, row: 0, column: 0 }; editor.view.dispatch(axis === "row" ? addTableRow(editor.state.tr, place, now.childCount) : addTableColumn(editor.state.tr, place, now.firstChild!.childCount));
    });
    return button;
  };
  table.append(contentDOM); scroll.append(table); dom.append(scroll, strip("column"), strip("row"));
  return { dom, contentDOM, update: (next) => next.type === node.type, stopEvent: (event) => event.target instanceof Element && event.target.closest("[data-table-add]") !== null, ignoreMutation: (mutation) => mutation.type !== "selection" && !contentDOM.contains(mutation.target) };
};

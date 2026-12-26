import { memo, useLayoutEffect, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { DisplayRow } from "../../shared/transcriptRows";
import { ArrowLeftIcon, ArrowRightIcon } from "lucide-react";
import { LIST_COLUMN, type MovedBlock, type TranscriptColumnsController } from "../transcriptColumns";

const ColumnRow = memo(function ColumnRow({ controller, row, renderRow }: { readonly controller: TranscriptColumnsController; readonly row: DisplayRow; readonly renderRow: (entry: { item: DisplayRow }) => ReactNode }) {
  return <div ref={controller.attachRow(row.key)} data-column-row className="column-row">{renderRow({ item: row })}</div>;
});
/** At the edge of the gap a block left: what stood there, and a way to bring it back. */
function MovedBlockNote({ controller, block }: { readonly controller: TranscriptColumnsController; readonly block: MovedBlock }) {
  const { name, kind, edge } = block;
  const what = name ? `${{ page: "Page", picture: "Picture", diagram: "Diagram", video: "Video", other: "Block" }[kind]}: ${name}` : { page: "The page", picture: "The picture", diagram: "The diagram", video: "The video", other: "This part" }[kind];
  return <div className={`moved-block ${edge}`}><button type="button" className="text-button" onClick={() => controller.bringBack(block)}>{edge === "top" ? <ArrowLeftIcon size={13} /> : <ArrowRightIcon size={13} />}<span>{what} is in the {edge === "top" ? "previous" : "next"} column</span></button></div>;
}
/**
 * The columns before the list's own. They live inside its scroll node, stuck to the viewport, so the wheel and the
 * scroll keys over any column move the one scroll position.
 */
export function TranscriptColumns({ controller, scrollNode, rows, count, width, stride, composerInset, header, renderRow }: {
  readonly controller: TranscriptColumnsController; readonly scrollNode: HTMLElement; readonly rows: ReadonlyArray<DisplayRow>; readonly count: number; readonly width: number; readonly stride: number; readonly composerInset: number;
  readonly header: ReactNode; readonly renderRow: (entry: { item: DisplayRow }) => ReactNode;
}) {
  const ranges = useSyncExternalStore(controller.subscribe, controller.ranges);
  const moved = useSyncExternalStore(controller.subscribe, controller.moved);
  const noteAt = (column: number, edge: MovedBlock["edge"]) => { const block = moved.find((entry) => entry.column === column && entry.edge === edge); return block ? <MovedBlockNote key={edge} controller={controller} block={block} /> : null; };
  // Places the columns against the rows the list has laid out, before they are painted.
  useLayoutEffect(() => { controller.committed({ rows, columnCount: count, columnWidth: width, composerInset }); });
  return createPortal(<div ref={controller.attachRoot} className="transcript-columns" role="group" aria-label="Earlier messages" onClickCapture={(event) => controller.holdDisclosure(event.target)}>
    {Array.from({ length: count }, (_, index) => count - 1 - index).map((column) => {
      const range = ranges[column];
      return <div key={column} className="transcript-column" style={{ left: -(column + 1) * stride, width }}><div data-column={column}><div>
        {range && range.first === 0 && range.last >= 0 ? header : null}
        {range ? rows.slice(range.first, range.last + 1).map((row) => <ColumnRow key={row.key} controller={controller} row={row} renderRow={renderRow} />) : null}</div></div><div data-column-notes={column} className="column-notes">{noteAt(column, "top")}{noteAt(column, "foot")}</div></div>;
    })}<div data-column-notes={LIST_COLUMN} className="column-notes of-list" style={{ width }}>{noteAt(LIST_COLUMN, "top")}</div></div>, scrollNode);
}

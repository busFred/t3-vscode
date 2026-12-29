import { useEffect, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { dragBox, fitAnswerShare, fitBox, SHEET_BELOW, SIDE_BY_SIDE_FROM, STANDARD_WINDOW, standardBox, windowArea, type BoxHandle, type QuestionWindow } from "../shared/questionWindow";

const HANDLES = ["n", "s", "w", "e", "nw", "se", "ne", "sw"] as const satisfies ReadonlyArray<BoxHandle>;
const isControl = (target: EventTarget) => target instanceof Element && target.closest("button, a, input, [role='tab']") !== null;
/** Follows a press until it ends. Nothing is kept when the system takes it away. */
export function followPress(event: ReactPointerEvent<HTMLElement>, onMove: (dx: number, dy: number) => void, onEnd: (kept: boolean) => void): void {
  if (event.button !== 0) return;
  // Keeps the keyboard in the answer and selects no text.
  event.preventDefault();
  const target = event.currentTarget, { pointerId, clientX, clientY } = event, ends = new AbortController();
  target.setPointerCapture(pointerId);
  const follow = (next: PointerEvent) => {
    if (next.pointerId !== pointerId) return;
    if (next.type !== "lostpointercapture") onMove(next.clientX - clientX, next.clientY - clientY);
    if (next.type === "pointermove") return;
    ends.abort(); onEnd(next.type === "pointerup");
  };
  for (const type of ["pointermove", "pointerup", "lostpointercapture"] as const) target.addEventListener(type, follow, { signal: ends.signal });
}

/** Size, place and split of the large question, the same for every question on this computer. `ownWindow`: it has a window of VS Code to itself, and fills it. */
export function useQuestionWindow(saved: QuestionWindow | undefined, save: (value: QuestionWindow) => void, ownWindow: boolean) {
  const [room, setRoom] = useState({ width: window.innerWidth, height: window.innerHeight }), [own, setOwn] = useState<QuestionWindow>(), [dragged, setDragged] = useState<Partial<QuestionWindow> | null>(null);
  // Only the browser knows when the tab changes its size.
  useEffect(() => { const look = () => setRoom({ width: window.innerWidth, height: window.innerHeight }); window.addEventListener("resize", look); return () => window.removeEventListener("resize", look); }, []);
  const kept = own ?? saved ?? STANDARD_WINDOW, { box: ownBox, row, column } = { ...kept, ...dragged };
  const sheet = room.width < SHEET_BELOW, area = windowArea(room.width, room.height), maximized = !sheet && !ownWindow && kept.maximized === true, fills = ownWindow || maximized, box = fills ? { x: 0, y: 0, ...room } : ownBox ? fitBox(ownBox, area) : standardBox(area), beside = !sheet && box.width >= SIDE_BY_SIDE_FROM;
  const share = beside ? row : column, part = sheet || share === null ? null : fitAnswerShare(share, beside ? box.width : box.height, beside ? "row" : "column");
  const keep = (change: Partial<QuestionWindow>) => { const next = { ...kept, ...change }; setOwn(next); save(next); };
  const toggleMaximized = () => keep({ maximized: !maximized });
  const drag = (event: ReactPointerEvent<HTMLElement>, changed: (dx: number, dy: number) => Partial<QuestionWindow>) => {
    let last: Partial<QuestionWindow> | null = null;
    followPress(event, (dx, dy) => { if (last || dx || dy) setDragged(last = changed(dx, dy)); }, (done) => { if (done && last) keep(last); setDragged(null); });
  };
  const handle = (which: BoxHandle) => (event: ReactPointerEvent<HTMLElement>) => drag(event, (dx, dy) => ({ box: dragBox(box, which, dx, dy, area) }));
  const style: CSSProperties | undefined = sheet ? undefined : { left: box.x, top: box.y, width: box.width, height: box.height };
  const answersStyle: CSSProperties | undefined = part === null ? undefined : beside ? { width: part * box.width } : { height: part * box.height, maxHeight: "none" };
  return {
    className: `question-page${sheet ? " sheet" : beside ? " beside" : ""}${fills ? " fills" : ""}`, style, answersStyle, maximized, onToggleMaximized: sheet || ownWindow ? undefined : toggleMaximized,
    topRow: sheet || ownWindow ? {} : {
      onPointerDown: (event: ReactPointerEvent<HTMLElement>) => { if (!maximized && !isControl(event.target)) handle("move")(event); },
      // The keyboard stays in the answer.
      onMouseDown: (event: { readonly target: EventTarget; readonly preventDefault: () => void }) => { if (!isControl(event.target)) event.preventDefault(); },
      onDoubleClick: (event: { readonly target: EventTarget }) => { if (!isControl(event.target)) toggleMaximized(); },
    },
    edges: sheet || fills ? null : <>{HANDLES.map((which) => <div key={which} aria-hidden="true" className="question-page-edge" data-edge={which} onPointerDown={handle(which)} />)}
      <svg aria-hidden="true" viewBox="0 0 10 10" className="question-page-grip"><path d="M9 1 1 9M9 5 5 9" stroke="currentColor" /></svg></>,
    /** Between text and answers; it stands in the part of the answers. */
    line: sheet ? null : <div aria-hidden="true" className="question-page-line" title="Drag to give one side more room. Double-click for the standard." onPointerDown={(event) => {
      const answers = event.currentTarget.parentElement; if (!answers) return;
      const { width, height } = answers.getBoundingClientRect();
      drag(event, (dx, dy) => beside ? { row: fitAnswerShare((width - dx) / box.width, box.width, "row") } : { column: fitAnswerShare((height - dy) / box.height, box.height, "column") });
    }} onDoubleClick={() => keep(beside ? { row: null } : { column: null })} />,
  };
}

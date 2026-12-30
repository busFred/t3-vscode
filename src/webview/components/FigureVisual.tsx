import { createContext, createElement, Fragment, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { ChartLineIcon, CodeIcon, Maximize2Icon } from "lucide-react";
import type { Figure, PlotFigure } from "../../../vendor/shared/src/figure.ts";
import type { FigureArea, FigureDrawing, FigureElement, MeasureFigureText } from "../../../vendor/shared/src/figureDrawing.ts";
import { codeBlockSource } from "../../shared/codeBlock";
import { diagramSource, figureNumbers } from "../textFlags";
import { ExpandedVisual } from "./ChatMedia";
import { CodeBlock, CopyCodeButton } from "./CodeBlock";

/** Whether the machine of the shown conversation has figures and update pages (`figuresAndUpdatesEnabled` of its settings). */
export const FigureContext = createContext(false);
export const isFigureFence = (language: string | undefined): boolean => language?.toLowerCase() === "figure";

type Engine = typeof import("../figure");
let engine: Engine | null = null, loading: Promise<Engine> | null = null;
function loadEngine(): Promise<Engine> {
  // A browser page has no such address of its own, so the checks serve the file at the root.
  const url = document.body.dataset.figureUrl ?? new URL("/figure.js", window.location.href).href;
  return loading ??= (import(/* @vite-ignore */ url) as Promise<Engine>).then((loaded) => engine = loaded, (cause: unknown) => { loading = null; throw cause; });
}

/** A figure an agent wrote as numbers, or its source once the reader asks for that. `copy` is what a selection over it copies. */
export function FigureVisual({ source, copy, language, finished }: { readonly source: string; readonly copy: string; readonly language: string; readonly finished: boolean }) {
  const asSource = diagramSource.use(source), canDraw = finished && source.trim().length > 0, drawn = canDraw && !asSource;
  const label = asSource ? "Show figure" : "Show code", Icon = asSource ? ChartLineIcon : CodeIcon;
  const toggle = canDraw ? <button type="button" className="icon-button code-block-tool" title={label} aria-label={label} onClick={() => diagramSource.set(source, !asSource)}><Icon size={13} /></button> : null;
  // Counted here, so that a number stays what it is while the code of a figure is shown.
  return <div className="figure-visual">{drawn ? <Drawn source={source} copy={copy} language={language} toggle={toggle} /> : <CodeBlock code={source} language={language} finished={finished} tools={toggle} />}</div>;
}
function Drawn({ source, copy, language, toggle }: { readonly source: string; readonly copy: string; readonly language: string; readonly toggle: ReactNode }) {
  const [loaded, setLoaded] = useState(engine), [failed, setFailed] = useState<string | null>(null), [large, setLarge] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // The engine is a file outside this bundle.
  useEffect(() => {
    if (loaded) return; let gone = false;
    void loadEngine().then((next) => { if (!gone) setLoaded(next); }, (cause: unknown) => { if (!gone) setFailed(cause instanceof Error ? cause.message : String(cause)); });
    return () => { gone = true; };
  }, [loaded]);
  const figure = useMemo(() => loaded?.read(source) ?? failed, [loaded, source, failed]);
  if (figure === null) return <CodeBlock code={source} language={language} />;
  if (typeof figure === "string") return <><p className="visual-failure" role="status">Unable to draw this figure: {figure}</p><CodeBlock code={source} language={language} /></>;
  // The page counts figures by CSS, which the large view stands outside of.
  const openLarge = () => setLarge([...(root.current?.closest(".update-page, .markdown")?.querySelectorAll(".figure-visual") ?? [])].findIndex((one) => one.contains(root.current)) + 1);
  return <>
    <div ref={root} data-figure={copy} data-citation-text={source.trim()}>
      <Sheet engine={loaded!} source={source} figure={figure} tools={<>{toggle}<CopyCodeButton source={codeBlockSource(source)} /><button type="button" className="icon-button code-block-tool" title="Open large" aria-label="Open large" onClick={openLarge}><Maximize2Icon size={13} /></button></>} />
    </div>
    {/* Search counts what the message says; a hit in here shows the source. */}
    <pre hidden data-diagram-source>{source}</pre>
    {large !== null ? <ExpandedVisual title={figure.caption} className="figure-large" onClose={() => setLarge(null)}><Sheet engine={loaded!} source={source} figure={figure} number={large} /></ExpandedVisual> : null}
  </>;
}

/** Names the reader hid, by the figure's text: they stay hidden when the row leaves the transcript and comes back. */
const hiddenNames = new Map<string, ReadonlySet<string>>();
const NONE: ReadonlySet<string> = new Set();
let canvas: CanvasRenderingContext2D | null = null;
const measureWith = (sansFont: string, serifFont: string): MeasureFigureText => (text, { size, isBold, isSans }) => {
  canvas ??= document.createElement("canvas").getContext("2d"); if (!canvas) return text.length * size * 0.5;
  canvas.font = `${isBold ? (isSans ? 600 : 700) : 400} ${size}px ${isSans ? sansFont : serifFont}`; return canvas.measureText(text).width;
};

function Sheet({ engine, source, figure, number, tools }: { readonly engine: Engine; readonly source: string; readonly figure: Figure; /** Without one the page counts. */ readonly number?: number; readonly tools?: ReactNode }) {
  const place = useRef<HTMLDivElement>(null), [frame, setFrame] = useState({ width: 0, sansFont: "" });
  const [hidden, setHidden] = useState(() => hiddenNames.get(source) ?? NONE), [at, setAt] = useState<number | null>(null), [focus, setFocus] = useState<string | null>(null);
  const isPlot = figure.kind !== "work", asTable = figureNumbers.use(source) && isPlot;
  // The width of the page is known to the browser only.
  useEffect(() => {
    const element = place.current!, read = () => { const width = Math.floor(element.clientWidth), sansFont = getComputedStyle(element).fontFamily; setFrame((last) => last.width === width && last.sansFont === sansFont ? last : { width, sansFont }); };
    read(); const observer = new ResizeObserver(read); observer.observe(element); return () => observer.disconnect();
  }, []);
  const drawing = useMemo(() => frame.width === 0 ? null : engine.drawFigure(figure, { width: frame.width, sansFont: frame.sansFont, measure: measureWith(frame.sansFont, engine.FIGURE_FONT), hidden, at, focus: focus !== null && hidden.has(focus) ? null : focus, ...(number === undefined ? {} : { maxHeight: 420 }) }), [engine, figure, frame, hidden, at, focus, number]);
  const toggleName = (name: string) => { const next = new Set(hidden); if (!next.delete(name)) next.add(name); hiddenNames.set(source, next); setHidden(next); };
  const view = (label: string, table: boolean) => <button type="button" className="figure-view" aria-pressed={asTable === table} onClick={() => figureNumbers.set(source, table)}>{label}</button>;
  return <div className="figure-sheet">
    <div className="visual-tools">{isPlot ? <span className="figure-views" role="group" aria-label="Show as">{view("Figure", false)}{view("Table", true)}</span> : null}{tools}</div>
    <div ref={place}>
      {asTable ? <div className="figure-letters figure-table"><Numbers engine={engine} figure={figure} /></div> : <>
        {drawing ? <div className="figure-drawing" style={{ height: drawing.height }}>
          {drawnElement(drawing.svg, 0)}
          {drawing.areas.length ? <ReadingAreas engine={engine} drawing={drawing} sansFont={frame.sansFont} /> : null}
          {drawing.plot && (figure.kind === "lines" || figure.kind === "bars") ? <PlotArea engine={engine} figure={figure} plot={drawing.plot} at={at} setAt={setAt} hidden={hidden} /> : null}
          {drawing.names.map(({ name, left, top, width, height }) => { const label = `${hidden.has(name) ? "Show" : "Hide"} ${name}`; return <button key={name} type="button" className="figure-name" title={label} aria-label={label} style={{ left, top, width, height }} onClick={() => toggleName(name)} onPointerEnter={() => setFocus(name)} onPointerLeave={() => setFocus(null)} />; })}
        </div> : null}
        <div className="figure-spoken"><Numbers engine={engine} figure={figure} /></div>
      </>}
    </div>
    <div className="figure-letters figure-caption"><strong>Fig. {number ?? <span className="figure-count" />}.</strong>{" "}{[figure.caption, ...(drawing?.notes ?? [])].join(" ")}</div>
  </div>;
}
function drawnElement({ tag, attributes, children }: FigureElement, key: number): ReactNode {
  const props = Object.fromEntries(Object.entries(attributes).map(([name, value]) => [name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase()), value]));
  return createElement(tag, { ...props, ...(tag === "svg" ? { "aria-hidden": true } : {}), key }, ...children.map((child, index) => typeof child === "string" ? child : drawnElement(child, index)));
}
/** Follows the mouse or the arrow keys, and the legend tells the values where it stands. */
function PlotArea({ engine, figure, plot, at, setAt, hidden }: { readonly engine: Engine; readonly figure: PlotFigure; readonly plot: NonNullable<FigureDrawing["plot"]>; readonly at: number | null; readonly setAt: (at: number | null) => void; readonly hidden: ReadonlySet<string> }) {
  const last = plot.at.length - 1;
  const follow = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect(), x = plot.left + ((event.clientX - box.left) / box.width) * plot.width;
    setAt(plot.at.reduce((nearest, place, index) => Math.abs(place - x) < Math.abs(plot.at[nearest]! - x) ? index : nearest, 0));
  };
  const keys = (event: KeyboardEvent) => {
    const next = { ArrowLeft: at === null ? last : Math.max(0, at - 1), ArrowRight: at === null ? 0 : Math.min(last, at + 1), Home: 0, End: last }[event.key];
    if (next !== undefined) setAt(next); else if (event.key === "Escape" && at !== null) setAt(null); else return;
    event.preventDefault(); event.stopPropagation();
  };
  return <div className="figure-plot" role="slider" tabIndex={0} aria-label={figure.caption} aria-valuemin={1} aria-valuemax={last + 1} aria-valuenow={(at ?? 0) + 1} aria-valuetext={engine.figureReading(figure, at ?? 0, hidden)}
    style={{ left: plot.left, top: plot.top, width: plot.width, height: plot.height }} onPointerDown={follow} onPointerMove={follow} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={keys} />;
}
/** A map or a spread: a box beside the mouse, or the place the arrow keys reached, tells the values there. */
function ReadingAreas({ engine, drawing, sansFont }: { readonly engine: Engine; readonly drawing: FigureDrawing; readonly sansFont: string }) {
  const [at, setAt] = useState<{ readonly area: number; readonly index: number } | null>(null), area = at ? drawing.areas[at.area] : undefined, reading = area && at && at.index < area.count ? area.reading(at.index) : null;
  return <>{drawing.areas.map((one, index) => <ReadingArea key={index} area={one} at={at?.area === index && at.index < one.count ? at.index : null} setAt={(next) => setAt(next === null ? null : { area: index, index: next })} />)}
    {reading ? <svg aria-hidden="true" className="figure-reading" width={drawing.width} height={drawing.height} fontFamily={engine.FIGURE_FONT} fontSize={13}>{drawnElement(engine.drawReading(reading, drawing, measureWith(sansFont, engine.FIGURE_FONT)), 0)}</svg> : null}</>;
}
function ReadingArea({ area, at, setAt }: { readonly area: FigureArea; readonly at: number | null; readonly setAt: (at: number | null) => void }) {
  const last = area.count - 1, { title, lines } = area.reading(at ?? 0);
  const follow = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setAt(area.nearest(area.left + ((event.clientX - box.left) / box.width) * area.width, area.top + ((event.clientY - box.top) / box.height) * area.height));
  };
  const keys = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ...(area.stride > 0 ? { ArrowUp: -area.stride, ArrowDown: area.stride } : {}) }[event.key], next = event.key === "Home" ? 0 : event.key === "End" ? last : step === undefined ? undefined : at === null ? 0 : at + step;
    if (next !== undefined) { if (next >= 0 && next <= last) setAt(next); } else if (event.key === "Escape" && at !== null) setAt(null); else return;
    event.preventDefault(); event.stopPropagation();
  };
  return <div className="figure-plot" role="slider" tabIndex={0} aria-label={area.name || "Values"} aria-valuemin={1} aria-valuemax={area.count} aria-valuenow={(at ?? 0) + 1} aria-valuetext={[title, ...lines].filter(Boolean).join(", ")}
    style={{ left: area.left, top: area.top, width: area.width, height: area.height }} onPointerDown={follow} onPointerMove={follow} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={keys} />;
}
function Numbers({ engine, figure }: { readonly engine: Engine; readonly figure: Figure }) {
  return engine.figureTables(figure).map(({ title, rows: [head = [], ...rows] }, table) => <Fragment key={table}>{title ? <div className="figure-table-title">{title}</div> : null}
    <table><thead><tr>{head.map((name, index) => <th key={index} scope="col">{name}</th>)}</tr></thead><tbody>{rows.map((cells, row) => <tr key={row}>{cells.map((cell, index) => <td key={index}>{cell}</td>)}</tr>)}</tbody></table></Fragment>);
}

import { createContext, Fragment, useContext, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import katex from "katex";
import { CodeIcon, ScrollTextIcon } from "lucide-react";
import type { PseudocodeInline, PseudocodeRow } from "../../../vendor/shared/src/pseudocode.ts";
import { codeBlockSource } from "../../shared/codeBlock";
import { diagramSource } from "../textFlags";
import { CodeBlock, CopyCodeButton } from "./CodeBlock";
import { previewEquation } from "./EquationPreview";

/** Whether the machine of the shown conversation has pseudocode drawn (`pseudocodeEnabled` of its settings). */
export const PseudocodeContext = createContext(false);

type Reader = typeof import("../pseudocode");
let reader: Reader | null = null, loading: Promise<Reader> | null = null;
function loadReader(): Promise<Reader> {
  // A browser page has no such address of its own, so the checks serve the file at the root.
  const url = document.body.dataset.pseudocodeUrl ?? new URL("/pseudocode.js", window.location.href).href;
  return loading ??= (import(/* @vite-ignore */ url) as Promise<Reader>).then((loaded) => reader = loaded, (cause: unknown) => { loading = null; throw cause; });
}
const drawFormula = (tex: string) => katex.renderToString(tex, { throwOnError: false, errorColor: "var(--destructive)", trust: false, strict: "ignore", maxSize: 20, maxExpand: 1000 });

/** A LaTeX algorithm, or its source once the reader asks for that. `copy` is what a selection over it copies. */
export function PseudocodeVisual({ source, copy, language, finished }: { readonly source: string; readonly copy: string; readonly language: string; readonly finished: boolean }) {
  const asSource = diagramSource.use(source), canDraw = finished && source.trim().length > 0, drawn = canDraw && !asSource;
  const label = asSource ? "Show pseudocode" : "Show code", Icon = asSource ? ScrollTextIcon : CodeIcon;
  const toggle = canDraw ? <button type="button" className="icon-button code-block-tool" title={label} aria-label={label} onClick={() => diagramSource.set(source, !asSource)}><Icon size={13} /></button> : null;
  // Counted here, so that a number stays what it is while the code of an algorithm is shown.
  return <div className="pseudocode-visual">{drawn ? <Drawing source={source} copy={copy} language={language} toggle={toggle} /> : <CodeBlock code={source} language={language} finished={finished} tools={toggle} />}</div>;
}
function Drawing({ source, copy, language, toggle }: { readonly source: string; readonly copy: string; readonly language: string; readonly toggle: ReactNode }) {
  const [engine, setEngine] = useState(reader), [failed, setFailed] = useState<string | null>(null);
  // The reader is a file outside this bundle.
  useEffect(() => {
    if (engine) return; let gone = false;
    void loadReader().then((loaded) => { if (!gone) setEngine(loaded); }, (cause: unknown) => { if (!gone) setFailed(cause instanceof Error ? cause.message : String(cause)); });
    return () => { gone = true; };
  }, [engine]);
  const result = useMemo(() => engine?.read(source, drawFormula) ?? failed, [engine, source, failed]);
  if (result === null) return <CodeBlock code={source} language={language} />;
  if (typeof result === "string") return <><p className="visual-failure" role="status">Unable to draw this algorithm: {result}</p><CodeBlock code={source} language={language} /></>;
  const { algorithm, formulas } = result, digits = String(algorithm.rows.findLast((row) => row.number !== null)?.number ?? "").length;
  return <Formulas.Provider value={formulas}>
    <div className="visual-tools">{toggle}<CopyCodeButton source={codeBlockSource(source)} /></div>
    <div className="pseudocode-drawn" data-pseudocode={copy} style={{ "--numbers": `${Math.max(2, digits) * 0.36}em` } as CSSProperties} onClick={(event) => { if (event.target instanceof HTMLElement) previewEquation(event.target); }}>
      <div className="pseudocode-title"><strong>Algorithm <span className="pseudocode-count" />{algorithm.caption.length ? ":" : null}</strong>{" "}<Inline nodes={algorithm.caption} /></div>
      <div className="pseudocode-rows">{algorithm.rows.map((row, index) => <Row key={index} row={row} verticalLines={algorithm.verticalLines} />)}</div>
    </div>
    {/* Search counts what the message says; a hit in here shows the source. */}
    <pre hidden data-diagram-source>{source}</pre>
  </Formulas.Provider>;
}

const Formulas = createContext<ReadonlyMap<string, string>>(new Map());
// All in em, so that the layout follows the font size, as in T3 Code.
const GUTTER = 0.6, INDENT = 1.25, HANGING = 1.5, NUMBER_SIZE = 0.7;
const NUMBER_STYLE: CSSProperties = { fontSize: `${NUMBER_SIZE}em`, width: `calc(var(--numbers) / ${NUMBER_SIZE})`, marginInlineEnd: `${GUTTER / NUMBER_SIZE}em` };
function Row({ row, verticalLines }: { readonly row: PseudocodeRow; readonly verticalLines: boolean }) {
  return <div className="pseudocode-row">
    <span className="pseudocode-number" aria-hidden="true" style={NUMBER_STYLE}>{row.number}</span>
    {verticalLines ? Array.from({ length: row.level }, (_, level) => <span key={level} aria-hidden="true" className="pseudocode-line" data-foot={row.feet.includes(level) || undefined} style={{ insetInlineStart: `calc(var(--numbers) + ${GUTTER + level * INDENT + 0.35}em)` }} />) : null}
    <span className="pseudocode-words" style={{ marginInlineStart: `${(row.level + row.shift) * INDENT}em`, paddingInlineStart: `${HANGING}em`, textIndent: `-${HANGING}em` }}><Inline nodes={row.content} /></span>
  </div>;
}
function Inline({ nodes }: { readonly nodes: ReadonlyArray<PseudocodeInline> }): ReactNode {
  return nodes.map((node, index) => {
    switch (node.kind) {
      case "text": return <Fragment key={index}>{node.text}</Fragment>;
      case "math": return <Formula key={index} tex={node.tex} />;
      case "break": return <br key={index} />;
      case "bold": return <strong key={index}><Inline nodes={node.children} /></strong>;
      case "italic": return <em key={index}><Inline nodes={node.children} /></em>;
      default: return <span key={index} className={node.kind === "caps" ? "pseudocode-caps" : "pseudocode-mono"}><Inline nodes={node.children} /></span>;
    }
  });
}
function Formula({ tex }: { readonly tex: string }) {
  return <span dangerouslySetInnerHTML={{ __html: useContext(Formulas).get(tex) ?? "" }} />;
}

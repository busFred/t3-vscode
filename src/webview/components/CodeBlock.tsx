import { memo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CheckIcon, CopyIcon, WrapTextIcon } from "lucide-react";
import { useActions } from "../actions";
import { useCodeColors } from "../codeColors";
import { codeBlockLanguageName, codeBlockLayout } from "../../shared/codeBlock";
import type { CodeToken } from "../../shared/codeColors";
import { unwrappedCode } from "../textFlags";

export function CopyCodeButton({ source }: { readonly source: string }) {
  const run = useActions(); const [copied, setCopied] = useState(false);
  return <button type="button" className="icon-button code-block-tool" title="Copy code" aria-label="Copy code" onClick={() => { void run("copyText", { text: source }).then(setCopied); }}>{copied ? <CheckIcon size={13} /> : <CopyIcon size={13} />}</button>;
}
function tokenStyle({ color, style = 0 }: CodeToken): CSSProperties {
  const line = [style & 4 ? "underline" : "", style & 8 ? "line-through" : ""].filter(Boolean).join(" ");
  return { ...(color ? { color } : {}), ...(style & 1 ? { fontStyle: "italic" } : {}), ...(style & 2 ? { fontWeight: "bold" } : {}), ...(line ? { textDecoration: line } : {}) };
}

/**
 * One grid row per logical line, number and text in the same row: a wrapped line grows its row and keeps its single
 * number, with nothing measured. The numbers are generated content, so they can be neither selected nor searched,
 * while each line keeps its closing newline so the displayed text, and a copied selection, are the source.
 */
export const CodeBlock = memo(function CodeBlock({ code, language, startLine, finished = true, tools }: {
  readonly code: string;
  readonly language?: string;
  /** First line's number; defaults to 1. Lets a file-range snippet show its real line numbers. */
  readonly startLine?: number;
  /** Colors wait for the last character: colored anew with every one, a long block would slow the reply down. */
  readonly finished?: boolean;
  /** Buttons before the copy button. */
  readonly tools?: ReactNode;
}): ReactNode {
  const { source, lines, first, digits } = codeBlockLayout(code, startLine);
  // Keyed by content: a block scrolled out of the virtualized transcript keeps the wrap the reader chose.
  const name = codeBlockLanguageName(language), wrap = !unwrappedCode.use(source);
  const body = useRef<HTMLPreElement>(null), colors = useCodeColors(body, source, language, finished);
  return <div className="code-block" data-wrap={wrap} role="group" aria-label={`${name} code`} style={{ "--code-digits": digits } as CSSProperties}>
    <div className="code-block-header">
      <span className="code-block-language" aria-hidden="true">{name}</span>
      <button type="button" className="icon-button code-block-tool" title="Wrap lines" aria-label="Wrap lines" aria-pressed={wrap} onClick={() => unwrappedCode.set(source, wrap)}><WrapTextIcon size={13} /></button>
      {tools}
      <CopyCodeButton source={source} />
    </div>
    <pre ref={body} className="code-block-body" tabIndex={wrap ? undefined : 0}><code className={language ? `language-${language}` : undefined}>{lines.map((line, index) => <span className="code-block-line" key={index}><span className="code-block-number" data-line={first + index} aria-hidden="true" /><span className="code-block-text">{colors?.[index]?.length
      ? <>{colors[index].map((token, at) => token.color || token.style ? <span key={at} style={tokenStyle(token)}>{token.text}</span> : token.text)}{"\n"}</>
      : line + "\n"}</span></span>)}</code></pre>
  </div>;
});

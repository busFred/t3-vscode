import { useEffect, useRef, useState } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { needsReading, updatePageMarkdown, type SessionUpdateOpenResult, type SessionUpdateRow, type UpdatePageView } from "../../shared/updatePages";
import { useActions } from "../actions";
import { bridge, Methods } from "../bridge-client";
import { useDateTimeFormat } from "../timeFormat";
import { AssistantSelectionMenu } from "./AssistantSelectionMenu";
import { ChatMarkdown } from "./ChatMarkdown";

/** The reader has not seen a page, or a part of it, as it is now. */
export function UpdateMark({ mark }: { readonly mark: NonNullable<SessionUpdateRow["mark"]> }) { return <span className="update-mark">{mark}</span>; }

const NOTICES: Record<Exclude<UpdatePageView["status"], "ready">, (machine: string) => string> = {
  loading: () => "Opening the page…",
  gone: () => "This page does not exist any more.",
  off: (machine) => `Figures and updates are switched off in the settings of ${machine}.`,
  old: (machine) => `${machine} runs a version without update pages. Update it to read this one.`,
  away: (machine) => `${machine} is not connected. The page shows when it is back.`,
  unknown: () => "The machine of this page is not known here any more.",
};

/** A page an agent keeps about one topic of a session, as a tab of its own. */
export function UpdatePage({ view }: { readonly view: UpdatePageView }) {
  const run = useActions(), { shortDateTime } = useDateTimeFormat(), time = (at: string) => shortDateTime(new Date(at));
  const [page, setPage] = useState<SessionUpdateOpenResult | null>(null), [failure, setFailure] = useState<string | null>(null), [copied, setCopied] = useState(false);
  const [body, setBody] = useState<HTMLElement | null>(null), sections = useRef<HTMLDivElement>(null), busy = useRef(false);
  const reads = failure === null && needsReading(view, page), revision = page?.revision ?? 0;
  // Reading tells the server that the reader sees the page, so it is asked for once the page is on screen. Every answer looks for the next change.
  useEffect(() => {
    if (!reads || busy.current) return;
    busy.current = true;
    void bridge.request<SessionUpdateOpenResult>(Methods.readUpdatePage).then((next) => { busy.current = false; setPage(next); }, (cause: unknown) => { busy.current = false; setFailure(cause instanceof Error ? cause.message : String(cause)); });
  }, [reads, revision]);
  // After a restart of VS Code the tab finds its page again.
  useEffect(() => bridge.saveViewState({ updatePage: view.href }), [view.href]);
  useEffect(() => { if (!copied) return; const timer = setTimeout(() => setCopied(false), 1200); return () => clearTimeout(timer); }, [copied]);
  const again = <button type="button" className="btn" onClick={() => setFailure(null)}>Try again</button>;
  const kept = page !== null && (view.status === "ready" || view.status === "away");
  const asOf = page ? `As of ${time(page.updatedAt)}` : "", settled = view.row?.isSettled ?? page?.isSettled ?? false;
  // On a first reading every section is new, which the page's own mark says once.
  const markOf = (section: SessionUpdateOpenResult["sections"][number]) => page?.mark === "new" ? null : section.mark;
  const jumpTo = (id: string) => [...sections.current?.children ?? []].find((section) => section.getAttribute("data-update-section") === id)?.scrollIntoView({ block: "start" });
  return <div className="update-page">
    <header className="chat-header">
      <div className="chat-heading">{view.sessionTitle ? <><button type="button" className="text-button" title="Open the session" onClick={() => void run("openSessionTab", { threadId: view.threadId })}>{view.sessionTitle}</button><span className="breadcrumb-divider">/</span></> : null}<strong>{view.row?.name ?? page?.name ?? "Update"}</strong></div>
      {kept ? <button type="button" className="icon-button" title="Copy page as Markdown" aria-label="Copy page as Markdown" onClick={() => void run("copyText", { text: updatePageMarkdown(page, asOf) }).then(setCopied)}>{copied ? <CheckIcon size={15} /> : <CopyIcon size={15} />}</button> : null}
      {view.row && view.status === "ready" ? <button type="button" className="btn" onClick={() => void run("settleUpdatePage", { isSettled: !settled })}>{settled ? "Open again" : "Settle"}</button> : null}
    </header>
    <div className="update-page-body" ref={setBody}>
      {!kept ? <div className="update-page-notice"><p role="status">{view.status !== "ready" ? NOTICES[view.status](view.machine) : failure === null ? NOTICES.loading(view.machine) : `The page could not be opened: ${failure}`}</p>{view.status === "ready" && failure !== null ? again : null}</div> : <article>
        {view.status === "away" ? <p className="update-page-strip" role="status">{view.machine} is not connected, so this page may have changed.</p> : null}
        {failure !== null ? <div className="update-page-strip"><span role="status">This page changed, but the change could not be read: {failure}</span>{again}</div> : null}
        <h1>{page.title}{page.mark === "new" ? <UpdateMark mark="new" /> : null}</h1>
        <p className="subtle">{asOf}</p>
        <ol className="update-contents">{page.sections.map((section, index) => { const mark = markOf(section); return <li key={section.id}><button type="button" className="text-button" onClick={() => jumpTo(section.id)}>{index + 1}. {section.heading}</button>{mark ? <UpdateMark mark={mark} /> : null}<time dateTime={section.updatedAt}>{time(section.updatedAt)}</time></li>; })}</ol>
        <div ref={sections}>{page.sections.map((section, index) => { const mark = markOf(section); return <section key={section.id} data-update-section={section.id} className={mark ? "marked" : undefined} aria-label={section.heading}>
          <h2>{index + 1}. {section.heading}{mark ? <UpdateMark mark={mark} /> : null}</h2>
          <ChatMarkdown text={section.text} threadId={view.threadId} />
        </section>; })}</div>
      </article>}
    </div>
    {/* The tab of an editor does not hand Ctrl+C to the clipboard by itself. */}
    <AssistantSelectionMenu viewport={body} onQuote={() => undefined} />
  </div>;
}

import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { attachPage, pageIn } from "../columnPages";
import { RowStates } from "../rowState";
import { ForkFeatures } from "../forkFeatures";
import { ExternalLinkIcon, Maximize2Icon, Minimize2Icon, RefreshCwIcon } from "lucide-react";
import { htmlVisualHeight, type HtmlVisual as HtmlVisualData, type ChatAssetSource } from "../../shared/chatVisuals";
import { useChatAsset } from "./ChatMedia";
import { useVisualTheme } from "../visualTheme";
import { useActions } from "../actions";
import { closeLargePage, enlargePage, holdRow, pageSignal, reportingPointer, wheelOnPage } from "../largePage";

/** `ofQuestion`: a page in a question card, whose source item is the request. */
export function HtmlVisual({ visual, threadId, source, ofQuestion = false }: { visual: HtmlVisualData; threadId: string; source: ChatAssetSource; ofQuestion?: boolean }) {
  const run = useActions(); const frame = useRef<HTMLIFrameElement>(null); const wrapper = useRef<HTMLDivElement>(null);
  const { asset, error, retry } = useChatAsset(threadId, source, { kind: "html", ...(ofQuestion ? { attachmentId: visual.attachmentId } : {}) });
  // With several columns two copies of this row can be mounted; they share the one page.
  const shared = useContext(RowStates) !== null, slot = useRef<HTMLDivElement>(null);
  const theme = useVisualTheme(); const [width, setWidth] = useState(728); const [loaded, setLoaded] = useState(false);
  const initialTheme = useRef(theme);
  useEffect(() => {
    const element = wrapper.current; if (!element) return;
    const observer = new ResizeObserver(([entry]) => { if (entry) setWidth(entry.contentRect.width); });
    observer.observe(element); return () => observer.disconnect();
  }, []);
  const canEnlarge = useContext(ForkFeatures), latest = useRef<{ src: string | undefined; updateTheme: () => void; enlarge: (open: boolean) => void }>({ src: undefined, updateTheme: () => {}, enlarge: () => {} });
  const updateTheme = () => (shared ? pageIn(slot.current) : frame.current)?.contentWindow?.postMessage({ jsonrpc: "2.0", method: "ui/notifications/host-context-changed", params: { theme: theme.appearance, styles: { variables: theme.variables } } }, "*");
  useEffect(() => { if (loaded) updateTheme(); }, [theme, loaded]);
  useEffect(() => {
    const open = (event: MessageEvent) => {
      if (shared) frame.current = pageIn(slot.current);
      if (!frame.current || event.source !== frame.current.contentWindow || !event.data || typeof event.data !== "object") return;
      const request = event.data as { jsonrpc?: unknown; method?: unknown; id?: unknown; params?: { url?: unknown } };
      const signal = canEnlarge && request.jsonrpc === "2.0" ? pageSignal(request) : null;
      if (signal) {
        const page = frame.current.parentElement!;
        if (signal === "rest") enlargePage(page); else if (signal === "wheel") wheelOnPage(page); else if (!closeLargePage(page)) latest.current.enlarge(false);
        return;
      }
      if (request.jsonrpc !== "2.0" || request.method !== "ui/open-link" || (typeof request.id !== "string" && typeof request.id !== "number") || typeof request.params?.url !== "string" || !/^https?:\/\//i.test(request.params.url)) return;
      // A link must follow a click in the graphic, as MCP apps already require. Without this an
      // agent's HTML opens links on render; VS Code only prompts for untrusted hosts, so a trusted
      // one (a code host, say) would open silently with an attacker-chosen URL.
      if (document.activeElement !== frame.current || !navigator.userActivation?.isActive) {
        frame.current?.contentWindow?.postMessage({ jsonrpc: "2.0", id: request.id, error: { code: -32000, message: "Links open only from a click in the graphic." } }, "*");
        return;
      }
      void run("openLink", { href: request.params.url, threadId }).then((ok) => {
        frame.current?.contentWindow?.postMessage({ jsonrpc: "2.0", id: request.id, ...(ok ? { result: {} } : { error: { code: -32000, message: "Could not open link." } }) }, "*");
      });
    };
    window.addEventListener("message", open); return () => window.removeEventListener("message", open);
  }, [run, threadId, shared, canEnlarge]);
  // Its row can go while it is large. A shared page closes when its last row goes.
  useEffect(() => { const page = shared ? null : frame.current?.parentElement; return () => { if (page) closeLargePage(page); }; }, [asset?.url, shared]);
  useEffect(() => { initialTheme.current = theme; setLoaded(false); }, [asset?.url]);
  const themeHash = `#t3-theme=${encodeURIComponent(JSON.stringify({ appearance: initialTheme.current.appearance, variables: initialTheme.current.variables }))}`;
  const src = asset ? `${reportingPointer(asset.url)}${themeHash}` : undefined; latest.current = { src, updateTheme, enlarge: (open) => enlarge(open) };
  useLayoutEffect(() => {
    const element = slot.current;
    if (!shared || !element || !asset) return;
    return attachPage(`${threadId}:${visual.attachmentId}`, element, asset.url, () => {
      const page = document.createElement("iframe");
      page.src = latest.current.src!; page.title = visual.title; page.className = "html-visual-frame"; page.referrerPolicy = "no-referrer";
      page.setAttribute("sandbox", "allow-scripts allow-forms allow-popups allow-modals"); return page;
    }, () => { setLoaded(true); latest.current.updateTheme(); });
  }, [shared, asset?.url, threadId, visual.attachmentId, visual.title]);
  // The page fills the view from where it is: as a popover it leaves its row without being moved, so it keeps running.
  const [large, setLarge] = useState(0);
  const enlarge = (open: boolean) => {
    const element = wrapper.current; if (!element) return;
    if (!open && !element.popover) return;
    if (open) { setLarge(element.offsetHeight); element.popover = "manual"; element.showPopover(); } else { element.hidePopover(); element.removeAttribute("popover"); setLarge(0); }
  };
  useEffect(() => {
    if (!large) return;
    const release = holdRow(wrapper.current!);
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); enlarge(false); } };
    document.addEventListener("keydown", close, true); return () => { document.removeEventListener("keydown", close, true); release(); };
  }, [large]);
  const page = <div ref={wrapper} className="html-visual" data-chat-visual="html">
    {error ? <div className="visual-failure" role="status">{error}<button type="button" className="text-button" onClick={retry}>Retry</button></div> : asset ? <>
      <div ref={slot} className="html-visual-slot" style={{ height: htmlVisualHeight(visual, width) }}>{shared ? null : <div className="html-visual-page"><iframe ref={frame} src={src} title={visual.title} className="html-visual-frame" sandbox="allow-scripts allow-forms allow-popups allow-modals" referrerPolicy="no-referrer" onLoad={() => { setLoaded(true); updateTheme(); }} /></div>}</div>
      <div className="visual-actions"><span>{visual.title}</span>{canEnlarge ? <button type="button" className="icon-button" title={large ? "Back to the chat" : "Open large"} aria-label={large ? "Back to the chat" : "Open visualization large"} onClick={() => enlarge(!large)}>{large ? <Minimize2Icon size={13} /> : <Maximize2Icon size={13} />}</button> : null}<button type="button" className="icon-button" title="Reload visualization" aria-label="Reload visualization" onClick={retry}><RefreshCwIcon size={13} /></button><button type="button" className="icon-button" title="Open visualization in browser" aria-label="Open visualization in browser" onClick={() => { void run("openLink", { href: `${asset.url}${themeHash}`, threadId }); }}><ExternalLinkIcon size={13} /></button></div>
    </> : <div className="visual-loading" role="status">Loading {visual.title}…</div>}
  </div>;
  return canEnlarge ? <div style={large ? { height: large } : undefined}>{page}</div> : page;
}

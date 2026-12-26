import { useContext, useEffect, useRef, useState } from "react";
import { ForkFeatures } from "../forkFeatures";
import { ExternalLinkIcon, Maximize2Icon, Minimize2Icon, RefreshCwIcon } from "lucide-react";
import { htmlVisualHeight, type HtmlVisual as HtmlVisualData, type ChatAssetSource } from "../../shared/chatVisuals";
import { useChatAsset } from "./ChatMedia";
import { useVisualTheme } from "../visualTheme";
import { useActions } from "../actions";

/** `ofQuestion`: a page in a question card, whose source item is the request. */
export function HtmlVisual({ visual, threadId, source, ofQuestion = false }: { visual: HtmlVisualData; threadId: string; source: ChatAssetSource; ofQuestion?: boolean }) {
  const run = useActions(); const frame = useRef<HTMLIFrameElement>(null); const wrapper = useRef<HTMLDivElement>(null);
  const { asset, error, retry } = useChatAsset(threadId, source, { kind: "html", ...(ofQuestion ? { attachmentId: visual.attachmentId } : {}) });
  const theme = useVisualTheme(); const [width, setWidth] = useState(728); const [loaded, setLoaded] = useState(false);
  const initialTheme = useRef(theme);
  useEffect(() => {
    const element = wrapper.current; if (!element) return;
    const observer = new ResizeObserver(([entry]) => { if (entry) setWidth(entry.contentRect.width); });
    observer.observe(element); return () => observer.disconnect();
  }, []);
  const updateTheme = () => frame.current?.contentWindow?.postMessage({ jsonrpc: "2.0", method: "ui/notifications/host-context-changed", params: { theme: theme.appearance, styles: { variables: theme.variables } } }, "*");
  useEffect(() => { if (loaded) updateTheme(); }, [theme, loaded]);
  useEffect(() => {
    const open = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || !event.data || typeof event.data !== "object") return;
      const request = event.data as { jsonrpc?: unknown; method?: unknown; id?: unknown; params?: { url?: unknown } };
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
  }, [run, threadId]);
  useEffect(() => { initialTheme.current = theme; setLoaded(false); }, [asset?.url]);
  const themeHash = `#t3-theme=${encodeURIComponent(JSON.stringify({ appearance: initialTheme.current.appearance, variables: initialTheme.current.variables }))}`;
  // The page fills the view from where it is: as a popover it leaves its row without being moved, so it keeps running.
  const canEnlarge = useContext(ForkFeatures), [large, setLarge] = useState(0);
  const enlarge = (open: boolean) => {
    const element = wrapper.current; if (!element) return;
    if (open) { setLarge(element.offsetHeight); element.popover = "manual"; element.showPopover(); } else { element.hidePopover(); element.removeAttribute("popover"); setLarge(0); }
  };
  useEffect(() => {
    if (!large) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); enlarge(false); } };
    document.addEventListener("keydown", close, true); return () => document.removeEventListener("keydown", close, true);
  }, [large]);
  const page = <div ref={wrapper} className="html-visual" data-chat-visual="html">
    {error ? <div className="visual-failure" role="status">{error}<button type="button" className="text-button" onClick={retry}>Retry</button></div> : asset ? <>
      <iframe ref={frame} src={`${asset.url}${themeHash}`} title={visual.title} className="html-visual-frame" style={{ height: htmlVisualHeight(visual, width) }} sandbox="allow-scripts allow-forms allow-popups allow-modals" referrerPolicy="no-referrer" onLoad={() => { setLoaded(true); updateTheme(); }} />
      <div className="visual-actions"><span>{visual.title}</span>{canEnlarge ? <button type="button" className="icon-button" title={large ? "Back to the chat" : "Open large"} aria-label={large ? "Back to the chat" : "Open visualization large"} onClick={() => enlarge(!large)}>{large ? <Minimize2Icon size={13} /> : <Maximize2Icon size={13} />}</button> : null}<button type="button" className="icon-button" title="Reload visualization" aria-label="Reload visualization" onClick={retry}><RefreshCwIcon size={13} /></button><button type="button" className="icon-button" title="Open visualization in browser" aria-label="Open visualization in browser" onClick={() => { void run("openLink", { href: `${asset.url}${themeHash}`, threadId }); }}><ExternalLinkIcon size={13} /></button></div>
    </> : <div className="visual-loading" role="status">Loading {visual.title}…</div>}
  </div>;
  return canEnlarge ? <div style={large ? { height: large } : undefined}>{page}</div> : page;
}

import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { createRequire } from "node:module";
import cssInjectedByJsPlugin from "vite-plugin-css-injected-by-js";

// Equations in the text and formulas of an algorithm share one KaTeX, the one rehype-katex brings. Two would add 280 KB.
const katex = createRequire(createRequire(import.meta.url).resolve("rehype-katex")).resolve("katex");

// Webview bundle: single IIFE file (dist/webview.js) with all CSS injected at
// runtime — the host-generated HTML carries no <link> tags, so the CSP stays
// tight (mirrors kimi-code/apps/vscode).
export default defineConfig({
  resolve: { alias: [{ find: /^katex$/, replacement: katex.replace(/katex\.js$/, "katex.mjs") }] },
  plugins: [react(), tailwindcss(), cssInjectedByJsPlugin(),
    { name: "omit-unused-mcp-schemas", transform(_code, id) {
      if (/[/\\]contracts[/\\]src[/\\]orchestratorMcp\.ts$/.test(id)) return { moduleSideEffects: false };
    } },
  ],
  build: {
    lib: {
      entry: "src/webview/main.tsx",
      formats: ["iife"],
      fileName: () => "webview.js",
      name: "t3vscode",
    },
    outDir: "dist",
    emptyOutDir: false,
    sourcemap: false,
    target: "es2022",
  },
  define: {
    "process.env.NODE_ENV": '"production"',
  },
});

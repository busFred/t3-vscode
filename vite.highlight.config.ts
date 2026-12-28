import { defineConfig } from "vite";
// Loaded only when a chat shows code of a known language, and then only that language's file.
export default defineConfig({
  plugins: [{
    name: "omit-unused-highlighting", enforce: "pre",
    // Colors come from VS Code's theme and the JavaScript engine reads the grammars, so the bundled themes and the WebAssembly engine are never loaded.
    resolveId(id) { return /^@shikijs\/themes\/|^@pierre\/theme(?:\/|$)|^shiki\/wasm$|^@shikijs\/engine-oniguruma\/wasm-inlined$/.test(id) ? "\0unused" : null; },
    load(id) { return id === "\0unused" ? "export default {};" : null; },
  }],
  build: { lib: { entry: "src/webview/highlight.ts", formats: ["es"], fileName: () => "index.js" }, outDir: "dist/highlight", emptyOutDir: true, copyPublicDir: false, sourcemap: false, target: "es2022", reportCompressedSize: false },
  define: { "process.env.NODE_ENV": '"production"' },
});

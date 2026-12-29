import { defineConfig } from "vite";
// The reader and the drawing of figures, loaded when a chat shows the first one.
export default defineConfig({
  build: { lib: { entry: "src/webview/figure.ts", formats: ["es"], fileName: () => "figure.js" }, outDir: "dist", emptyOutDir: false, copyPublicDir: false, sourcemap: false, target: "es2022", reportCompressedSize: false },
  define: { "process.env.NODE_ENV": '"production"' },
});

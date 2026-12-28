import { defineConfig } from "vite";
// The reader of LaTeX algorithms, loaded when a chat shows the first one.
export default defineConfig({
  build: { lib: { entry: "src/webview/pseudocode.ts", formats: ["es"], fileName: () => "pseudocode.js" }, outDir: "dist", emptyOutDir: false, copyPublicDir: false, sourcemap: false, target: "es2022", reportCompressedSize: false },
  define: { "process.env.NODE_ENV": '"production"' },
});

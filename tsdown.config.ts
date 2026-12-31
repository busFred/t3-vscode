import { defineConfig } from "tsdown";

// Extension host bundle. ESM ("type": "module"); `vscode` is provided by the
// host at runtime. Vendored @t3tools/* workspace packages are bundled in.
export default defineConfig({
  entry: { extension: "src/extension.ts", "extension-pdf-pages": "src/host/pdfPagesProcess.ts" },
  format: ["esm"],
  target: "node20",
  outDir: "dist",
  clean: false,
  sourcemap: true,
  platform: "node",
  shims: true,
  outputOptions: { chunkFileNames: "extension-[name].mjs" },
  // The contracts barrel also exports server-side MCP schemas that the extension never uses.
  plugins: [{ name: "omit-unused-mcp-schemas", transform(_code, id) {
    if (/[/\\]contracts[/\\]src[/\\]orchestratorMcp\.ts$/.test(id)) return { moduleSideEffects: false };
  } }],
  // Workspace packages export TypeScript. VS Code must load compiled code,
  // without depending on pnpm symlinks or Node's TypeScript loader.
  deps: { neverBundle: ["vscode"], alwaysBundle: [/^(?!vscode$|node:)[^./]/], onlyImport: ["vscode"], onlyBundle: false },
});

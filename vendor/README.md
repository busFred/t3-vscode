# Vendored T3 Code packages

Source copied (src only) from the T3 Code repo:

- **Upstream:** <https://github.com/pingdotgg/t3code>
- **Source pin:** [`VERSION.json`](./VERSION.json)

## What is here

| Package | Upstream path | Vendored path | Contents |
| --- | --- | --- | --- |
| `@t3tools/contracts` | `packages/contracts` | `vendor/contracts` | whole `src/` |
| `@t3tools/shared` | `packages/shared` | `vendor/shared` | whole `src/` except `managedPolicyFile.ts` |
| `@t3tools/client-runtime` | `packages/client-runtime` | `vendor/client-runtime` | whole `src/` |
| `@t3tools/provider-*` | `packages/provider-*` | `vendor/provider-*` | client halves only |
| `@t3tools/source-control-*` | `packages/source-control-*` | `vendor/source-control-*` | `shared/` halves and the registry only |
| `@t3tools/secret-provider-*` | `packages/secret-provider-*` | `vendor/secret-provider-*` | `shared/` definitions and the registry only |
| `@t3tools/issue-tracker-linear` | `packages/issue-tracker-linear` | `vendor/issue-tracker-linear` | `shared/issueUrl.ts` only |

Since 0.1.x, `client-runtime` imports provider and source-control packages.
Only the client-side modules it reaches are vendored: the files reachable from
`@t3tools/provider-*/client`, `@t3tools/provider-core/modelShortName`,
`@t3tools/source-control-definitions/registry`,
`@t3tools/secret-provider-definitions/registry` and
`@t3tools/source-control-core/shared/{definition,threadPullRequests}` and
`@t3tools/issue-tracker-linear/shared/issueUrl`.

0.1.9 added two closure packages: `source-control-cursor-origin` (reached from
`source-control-definitions/registry`) and `secret-provider-definitions` with its
`secret-provider-core` and `secret-provider-onepassword` definitions (reached from
`client-runtime/src/secretRequest.ts`).
0.1.10 added no closure packages or entries. It added runtime dependencies
`remark-gfm`, `remark-parse` and `unified` to `client-runtime` and
`get-east-asian-width` and `micromark-util-decode-string` to `shared`, and moved
`@pierre/diffs` to 1.7.0-beta.4.
0.1.11 added one closure package, `issue-tracker-linear` (reached from
`client-runtime/src/issueLinks.ts`), and the runtime dependency `gt-i18n` in
`client-runtime` and `shared`. `gt-i18n` `msg()` returns the English text unchanged
when it has no variables or context, and appends an encoded suffix otherwise; resolve
those with `mFallback` (the default `resolve` argument of the `*Copy` helpers).
Upstream moved translatable text out of `usageLimits.ts` into `usageLimitsCopy.ts`, so
the extension imports `collectLimitNotices`, `formatDuration` and `formatResetsIn`
from `@t3tools/shared/usageLimitsCopy`.
0.1.15 added no closure packages. It added the runtime dependency `emojibase-data`
to `client-runtime` (lazily imported by read-aloud, which the extension does not use).
0.1.17 added no closure packages. `client-runtime` and `shared` gained runtime
dependencies (`@tiptap/*`, `culori`, `jsonc-parser`, `unicode-segmenter`, `emoji-regex`,
`lucide`) that only modules the extension does not import use. `gt-i18n` moved to
12.0.0-samsara and the `*Copy` helpers now default to `mSource`, which throws until GT is set
up, so `src/shared/sourceText.ts` initializes English once; the extension and webview entries,
`hostState.ts`, `t3Client.ts` and the unit-test command import it, and the root declares
`gt-i18n` at the vendored version. `shared/src/shell.ts` names `koffi`'s type for a server-only
reader; `src/types/koffi.d.ts` stands in for the devDependency the sync drops.
To sync an upstream sync branch that no fork release tag reaches, pass its upstream version:
`node scripts/sync-vendor.mjs <checkout> <commit> 0.1.17`.
The vendored 0.1.17 copy comes from the released tag: `node scripts/sync-vendor.mjs <checkout> v0.1.17-rev.0`.
0.1.18 removed the entry point `@t3tools/contracts`, so every import names its module, such as
`@t3tools/contracts/orchestrationV2`. It added the closure packages `provider-copilot` and
`source-control-bitbucket-data-center`, moved Effect to 4.2.2 and `gt-i18n` to 12.0.0, and uses
`Map.groupBy` in a module the extension does not import, hence `ES2024.Collection` in `tsconfig.json`.
T3 Code patches Effect with ML-DSA keys for relay tokens, which the extension neither makes nor reads;
an adapter leaves that one file unchecked.
`scripts/vendor-closure.mjs` computes that file set; its only external
dependency is Effect. Their package.json files are trimmed to package identity, the reached `exports`
and the dependencies those files import.

## What was excluded

- All `*.test.ts` and `*.bench.ts` files, and `packages/shared/src/testing/`.
- `shared/src/managedPolicyFile.ts` and its export: it needs the native `ffi-rs`
  module and is only used by the server.
- Server halves of the provider and source-control packages (SDKs, keyrings,
  drivers).
- All `devDependencies` from the copied package.jsons (test-only tooling).

## Why

Single pinned copy of the T3 wire protocol (`contracts`) plus the shared/client
runtime, vendored so the extension builds against a frozen schema instead of a
moving upstream. See `docs/t3-vscode-architecture.md` for the decision record.
The extension refuses servers older than 0.1.5 (`src/shared/serverVersion.ts`):
0.1.5 removed `server.getSettings`, `scheduledTasks.list` and
`orchestration.subscribeArchivedShell`.

## Rendering adapter provenance

The extension adapters inspected the T3 Code Web UI for `html_render` attachment metadata, responsive heights and theme notifications, and the upstream UI for markdown, KaTeX, media and subagent navigation behavior. These adapters live in `src/shared/` and `src/webview/`; they do not replace the vendored protocol packages or embed the entire original Web UI.

## License

MIT, Copyright (c) 2026 T3 Tools Inc. The full license text is in
[`LICENSE.t3code`](./LICENSE.t3code) and **must ship with any distribution** of
this extension (third-party notices).

[LICENSE.remark-math](LICENSE.remark-math) retains the license from the [rehype-katex 7.0.1 release](https://github.com/remarkjs/remark-math/blob/rehype-katex%407.0.1/license); the same license is present in the [remark-math 6.0.0 release](https://github.com/remarkjs/remark-math/blob/6.0.0/license), and both npm packages omit a standalone license file. The notice generator includes it in the bundled dependency notices.

## Runtime dependencies (for the root package.json)

The vendored manifests declare their runtime dependencies and keep
`workspace:*` references to each other. The workspace override pins one Effect
version; the root also declares Effect because the host adapter imports it.

- `effect` must resolve to exactly one version, matching the vendored manifests.
- The remaining versions come from the fork's `pnpm-workspace.yaml` catalog;
  see each vendored package.json.

## Syncing from the fork

```sh
node scripts/sync-vendor.mjs /path/to/myt3code [tag-or-commit]
```

The script reads the committed source (HEAD by default). For an untagged commit,
`VERSION.json` records the nearest fork release as its base and marks the source
unreleased. The script computes the client closure (including new
entries imported by the whole packages), resolves catalog dependencies, trims
exports and applies the extension adapters from `scripts/vendor-patches/`.
It updates `VERSION.json`, removes obsolete package files, and reports new
external runtime dependencies and the Effect version. Align the root dependency
and workspace override with Effect, then run `pnpm install`, `pnpm typecheck`,
`pnpm test` and `pnpm build`. Check that no `three` import reaches the bundles.

The adapter patch preserves Windows command escaping, forward-compatible
scheduled tasks and the RPC `run`/`send` parameter types needed by plain TypeScript.
If a future upstream change conflicts with the patch, review and rebase it before
syncing. The source checkout is read-only throughout.

## Known caveats

- `client-runtime` still declares `three`, `jszip` and `@pierre/diffs`; only
  device, zip and diff modules use them, and the extension does not import those.

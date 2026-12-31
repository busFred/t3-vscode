# Local VSIX packaging and publication history

Current owner policy: build local installers after implementation and review; packaging gives no permission to publish. Since December 29, 2026 every finished change is released on GitHub without asking again, with the next patch version and as a normal release, not a prerelease (see AGENTS.md). On the Marketplace publish only the exact version and channel the owner authorizes; each permission covers that version and channel only. The sections below record them.

Current release checkpoint: v0.3.35 is on the stable release channel (December 31, 2026) and v0.3.31 on the prerelease channel (December 30, 2026), each with a tag and a GitHub release. The sections below have all earlier ones.

## Version policy

Read the version directly from `package.json`; use the same value in release notes and installer filenames. Local revisions may rebuild the same unpublished candidate version. Raise the patch number for each GitHub release; keep the channel metadata unchanged unless the owner requests a change. Historical versions remain in the feature history.

## Build and review

1. Complete the requested implementation, raise the patch version, and update the changelog and linked feature history.
2. Run relevant unit, type, browser and isolated native checks; use GPT-6 Luna with low effort only when a live provider check is needed.
3. Start a regression reviewer with fresh context, resolve blockers, obtain final signoff and record the outcome in the feature history.
4. Run `node scripts/verify-edh.mjs --base-dir <isolated-home> --undo-only` against an isolated T3 server. It records a stamp of the exact source, and `pnpm package` refuses to build without a matching one (see AGENTS.md, "Protected behavior: native undo").
5. Run `pnpm package` and verify the VSIX version, publisher, channel metadata and bundled assets. Store the installer and checksum under `target-installer/`.

The packaging script reads the existing manifest and derives the prerelease flag from `preview: true`. Keep packaging separate from Marketplace publication, and publish there only the specifically authorized version/channel. Packaging does not authorize installation into the normal VS Code profile. T3 Code and providers remain separately installed applications.

## First public release

- Published `hungtienhuang.t3-vscode` version **0.1.12** to the prerelease channel on **October 7, 2026**, from source commit `3e9d971`.
- Made `busFred/t3-vscode` public with the owner's explicit permission and verified anonymous access to all README screenshots and development documentation.
- Passed 121 unit tests, browser checks, isolated native editor-reference checks and a fresh-context regression review before packaging.
- Installed the reviewed local VSIX successfully into disposable VS Code storage without changing the normal profile.
- VSIX SHA-256: `82c59225f4f27f29ed561c4e39e441df76f6177b00ca74c60b41637b2be495ff`.

At 04:22 UTC on October 7, the Marketplace reported version 0.1.12 with the prerelease property but had not marked it validated, and an isolated Marketplace installation still reported the extension unavailable. The local VSIX installation passed; Marketplace installation remains pending its validation and discovery update.

## 0.1.13 release-channel publication

- Published `hungtienhuang.t3-vscode` **0.1.13** to the release channel on **October 8, 2026 at 02:52 UTC**, from source commit `eaed9fe`, following the owner's release-only instruction.
- Created separate feature commits for search (`6a8bf16`), new chats (`ce2ebd5`), History (`f710323`), Markdown tools (`3dfa071`), draft recovery (`b39b925`), response display/status (`ae88a2b`), usage labeling (`3775dc0`) and onboarding (`eb9c297`).
- Passed 163 deterministic tests, per-commit TypeScript checks, both browser suites, the full build and fresh-context regression review; verified the exact package assets and installation in disposable VS Code/T3 storage.
- Confirmed the authenticated Marketplace record has no prerelease property and matches the reviewed VSIX SHA-256: `1145eecba0f40d00debc42023867e41584d81ea8dbc899dafa58dbd6f7007b35`.
- Confirmed prerelease 0.1.12 retains its version, properties, update time and package checksum; no prerelease was uploaded.
- Marketplace accepted the upload; its validation flag is still pending and the public listing has not refreshed yet, so Marketplace installation is not claimed verified.

## 0.1.14 preview-channel publication

- Published `hungtienhuang.t3-vscode` **0.1.14** to the prerelease channel on **October 8, 2026**, after the owner explicitly authorized the version increase for the Windows pairing fix.
- Reviewed the complete working changes against stable source revision `74aed3f`; the fresh-context reviewer approved the final candidate with no blocking or actionable findings before packaging.
- Passed 171 tests, TypeScript checking and the full build; the reviewer independently passed 28 focused tests and checked all 48 feature requirements.
- Confirmed the host, webview and Mermaid bundles match the earlier tested Windows revision byte for byte, preserving its two complete browser suites and real isolated Linux pairing evidence; native Windows execution remains unverified.
- Verified the 41-file universal VSIX has `preview: true`, the Marketplace prerelease property, the exact reviewed runtime/assets, 20 math fonts and three screenshots; installed it successfully into disposable user, extension, shared and T3 storage.
- Downloaded the uploaded package and confirmed SHA-256 `6bb5df730f752f82619a9ad13d1fae63753f56584618d23c6bc46914b4628b04` matches `target-installer/t3-vscode-0.1.14.vsix` exactly.
- Confirmed stable 0.1.13 retains its channel, properties, update time and package SHA-256 `1145eecba0f40d00debc42023867e41584d81ea8dbc899dafa58dbd6f7007b35`.
- At 04:17 UTC, the authenticated record lists 0.1.14 as prerelease with validation pending; the public validated catalog still lists release 0.1.13 and prerelease 0.1.12, so installation of 0.1.14 from Marketplace is not yet claimed verified.

## 0.1.15 release-channel publication

- Published `hungtienhuang.t3-vscode` **0.1.15** to the release channel on **October 8, 2026**, after the owner confirmed that 0.1.14 preview works and explicitly requested release-channel availability.
- Changed only version/channel metadata and release documentation relative to the published preview; the host, webview and Mermaid bundles are byte-identical to 0.1.14.
- Passed all 171 tests, TypeScript checking and the full build; a fresh-context reviewer independently passed 56 focused tests, inspected all 48 feature requirements and approved the final 547-file candidate with no blocking or actionable findings before packaging.
- Verified the 41-file universal VSIX uses `preview: false`, omits the prerelease property and contains the exact reviewed assets, including 20 math fonts and three screenshots; installation passed in disposable user, extension, shared and T3 storage.
- Downloaded the published release and confirmed SHA-256 `b2a4f9ef7b0058161f91b29ed8e5ccb288a2cc08fa7af3fec45caacc58b0ed72` matches `target-installer/t3-vscode-0.1.15.vsix` exactly.
- Confirmed existing 0.1.14 preview and 0.1.13 release packages retain their channels, properties, update times and exact checksums.
- At 08:34 UTC, Marketplace has accepted 0.1.15 as a normal release but validation is pending; the public validated catalog still lists 0.1.14 preview and 0.1.13 release, so Marketplace installation of 0.1.15 is not yet claimed verified.

## 0.1.16 release-channel publication

- Published the reviewed 0.1.16 VSIX to the stable release channel on October 8, 2026, following the owner's explicit request; left the version unchanged and omitted the prerelease flag.
- Confirmed the local package has `preview: false` and SHA-256 `b5951a6737e5b7da80f6db3d068d00eb73641cd987a7014a2e784b5ec856e672`; `vsce` reported successful publication.
- The metadata read at 22:55 UTC still showed stable 0.1.15 and prerelease 0.1.14; a 23:02 UTC read lists stable 0.1.16 with the exact uploaded SHA-256, followed by stable 0.1.15 and prerelease 0.1.14. Marketplace installation was not tested.
- The uploaded VSIX retains its pre-publication changelog wording (“unpublished”); the repository changelog is corrected after upload, but the uploaded version cannot be replaced without a new version.
- Scope this authorization to this exact 0.1.16 stable release; future publication still requires the owner's explicit version/channel request.

## 0.1.17 prerelease-channel publication

- Published `hungtienhuang.t3-vscode` v0.1.17 to the Marketplace prerelease channel on October 9, 2026, from clean source commit `1666397`, compared with published stable baseline `b71e129`.
- The fresh-context regression reviewer approved the final candidate with no blocking findings. The candidate contains the reviewed response-diff feature, prerelease metadata and release documentation only; later resize changes were excluded.
- Passed 200 deterministic tests, TypeScript checking, full builds and browser regression suite. Verified a 41-file VSIX with version 0.1.17, publisher `hungtienhuang`, `preview: true` and `Microsoft.VisualStudio.Code.PreRelease=true`.
- VSIX: `target-installer/t3-vscode-0.1.17-prerelease.vsix`; SHA-256: `4bcca3233309c4e6d395e044f61270c49fde2ef8a1f0fa0739fc2d3b83fef06f`. `vsce` reported successful publication.
- At 01:13 UTC on October 10, Marketplace metadata still listed stable 0.1.16 and prerelease 0.1.14; public listing propagation and validation remain pending. No Marketplace installation was attempted.

## 0.1.18 release-channel publication

- Published `hungtienhuang.t3-vscode` **0.1.18** to the stable release channel on **October 10, 2026**, from source commit `251cfec`, after the owner explicitly authorized that exact version and channel.
- Set `preview: false` (no `--pre-release`) and kept the manifest version at 0.1.18; updated the changelog and README wording so the release no longer says "unpublished".
- Passed TypeScript checking and all 204 deterministic tests; `pnpm package` produced the 41-file VSIX at `target-installer/t3-vscode-0.1.18.vsix` with version 0.1.18, publisher `hungtienhuang`, `preview: false`, no `Microsoft.VisualStudio.Code.PreRelease` property and `t3-vscode.usage.refreshIntervalSeconds` in `extension/package.json`.
- Published with `vsce publish --packagePath target-installer/t3-vscode-0.1.18.vsix`; vsce reported success.
- VSIX SHA-256: `6745637546405b2f84330a080df0428ae907529c4d311c8252cc551938078de5`, recorded in `target-installer/t3-vscode-0.1.18.vsix.sha256`.
- Post-publish Marketplace readback (`vsce show --json`) still listed prerelease 0.1.17 as the latest entry, with 0.1.16 and 0.1.15 stable; the 0.1.18 listing is not yet visible, so its listed checksum, channel and validation are not yet confirmed. Marketplace installation was not tested.

## 0.1.19 prerelease-channel publication

- The owner explicitly authorized publication of **0.1.19** to the Marketplace prerelease channel on **October 10, 2026**; the authorization does not extend to the stable release channel or to any other version.
- A third round of fresh-context regression review compared the final usage-refresh change set with published baseline `7e19b2d` and returned no blocking findings, so the candidate was cleared for packaging. The first round's two behaviour findings were fixed and confirmed by the second round; the third round covered the later reconnect and reappearing-meter handling, which the second round had not seen.
- Bumped the manifest to 0.1.19 and set `preview: true`, which is what makes `scripts/package-vsix.mjs` pass `--pre-release`.
- Corrected the `t3-vscode.usage.refreshIntervalSeconds` description before packaging, because the uploaded VSIX keeps whatever text it was built with: it now states that jitter makes the default 300 to 360 seconds, and that automatic refreshes pause while no meter is displayed. The README was rewritten separately for this release.
- The packaging script passes `--out target-installer`, so vsce names the file `t3-vscode-0.1.19.vsix` with no channel suffix, matching 0.1.18. The `-prerelease` suffix on `t3-vscode-0.1.17-prerelease.vsix` was a one-off manual copy and is not the convention.

- Published `hungtienhuang.t3-vscode` **0.1.19** to the Marketplace **prerelease** channel on **October 11, 2026** at 03:19 UTC, from clean source commit `8bb923f`, compared with published stable baseline `7e19b2d`. Published with `npx vsce publish --packagePath target-installer/t3-vscode-0.1.19.vsix`; vsce reported `DONE  Published hungtienhuang.t3-vscode v0.1.19.`
- Re-verified on the landed tree immediately before packaging: `pnpm run typecheck` clean, `pnpm test` 222/222, `pnpm run build` successful.
- Verified the packaged `extension/package.json` carries version 0.1.19, publisher `hungtienhuang` and `preview: true`, that `extension.vsixmanifest` carries `Microsoft.VisualStudio.Code.PreRelease` with value `true`, that `t3-vscode.usage.refreshIntervalSeconds` keeps default `300` with the corrected jitter and display-pause description, and that the packaged readme is the new 76-line landing page.
- VSIX: `target-installer/t3-vscode-0.1.19.vsix` (3.08 MB); SHA-256 `f7b03c21adb43d2fab3eb7c91159ef051a329b96ac547ed934f6b7297ef74765`, recorded in `target-installer/t3-vscode-0.1.19.vsix.sha256`. The 0.1.18 installer and its checksum were left untouched.
- The package holds **45 files**, not the 41 of 0.1.17 and 0.1.18. The increase is the README gallery growing from three screenshots to seven; `docs/screenshots/*.png` is in the `.vscodeignore` allowlist, so each image ships. All seven were confirmed present in the package. A count of 45 is correct for this release, not a packaging fault.
- Screenshot privacy: the owner's hostname `hungtien-p1g6l` is visible twice in `docs/screenshots/scheduled-tasks.png` — in the task editor header and in the `Time on hungtien-p1g6l` label. The owner was shown this and decided to **ship it as-is**. The image must not be recaptured, retouched or substituted on that account. No email address, token or path outside `/tmp` appears in any of the seven images, and Account & Usage is collapsed wherever the sidebar is visible.
- Post-publish Marketplace readback (`npx vsce show hungtienhuang.t3-vscode --json`) at 03:20 UTC listed versions 0.1.18, 0.1.17, 0.1.16, 0.1.15, 0.1.14, 0.1.13 and 0.1.12, with extension `lastUpdated` still `2026-10-10T18:09:33.910Z` — the 0.1.18 upload. **0.1.19 was absent from the listing**, so its listed channel, checksum and Marketplace validation are not confirmed by this read; only the publish call's success is. This matches 0.1.16, 0.1.17 and 0.1.18, whose listings all lagged their uploads. Marketplace installation was not tested.
- Listing-link caveat: `docs/user-guide.md` is not bundled in the VSIX, and vsce rewrote the readme's relative links to `https://github.com/busFred/t3-vscode/{raw,blob}/HEAD/...`. At publication `origin/main` was at `70041b1`, which predates the user guide and the four new screenshots, so until the owner pushes `4d470c2` and `8bb923f` the listing's **User guide** link resolves to a missing file, four of the seven gallery images do not load and the other three show their pre-0.1.19 captures. Publishing does not authorize a push; the owner decides.

### Known findings deliberately deferred past 0.1.19

The owner reviewed these and chose to ship as they are. None is a regression against 0.1.18: each degrades to 0.1.18's untargeted sweep or to a meter advancing no later than it used to, never to new behaviour. Changing reviewed implementation code on the eve of the prerelease would also invalidate the sign-off and require a further review round. All four are candidates for 0.1.20.

- `src/shared/usage.ts` returns `undefined` both for "no instance to target" and for "sweep every instance", so a single displayed meter whose account carries an empty `instanceIds` list makes each tick perform the untargeted sweep the fix exists to avoid. The mitigation silently does not apply in that configuration. Deferred because the result matches 0.1.18 exactly and a fix needs a distinct sentinel plus a caller change.
- `usageRefreshTarget` prefers the active conversation's own instance before the installed-and-enabled filter, so a thread bound to an uninstalled or disabled instance keeps that account's meter pinned to its last value while a live sibling exists. The second review round considered and accepted this, judging that such a thread cannot be used anyway; the third round agreed on the facts and differed only on severity. Deferred as a judgement call rather than a defect.
- `overdue()` treats a disabled periodic refresh (`intervalMs === null`, i.e. the setting at `0`) as permanently overdue, so in that configuration the busy gate does not defer the single connect refresh. Bounded to one refresh per connect, since no ticks exist when periodic refresh is off.
- Switching the single displayed meter to a different account changes the refresh target without requesting a refresh, because `setDisplayed` sees no false-to-true transition. The new account's figures then advance at the next tick instead of immediately. This is the intended cost of targeting plus the 300-second default.

## 0.1.20 prerelease-channel publication

- The owner explicitly authorized publication of **0.1.20** to the Marketplace prerelease channel on **October 11, 2026**; the authorization does not extend to the stable release channel or to any other version.
- `preview: true` carried over unchanged from 0.1.19, which is what makes `scripts/package-vsix.mjs` pass `--pre-release`; the manifest version was bumped to 0.1.20 at the owner's request and nothing else in the channel metadata changed.
- Five rounds of fresh-context regression review covered the release. They found four blocking defects, every one introduced by this change set, each fixed with a test confirmed to fail against the pre-fix code: a whole-file `@` token claiming a longer path that extended it at a `.` boundary; the quote-stripping pattern exceeding the regular-expression size limit; its line-based replacement failing to hide the readable block when a comment contained a newline; and a quote-capture change that stopped 17 of 37 real message shapes resolving a whole-message quote, which was withdrawn rather than patched because that file is a pinned port of T3 Code's reader and the divergence would have been permanent. The final round cleared the candidate with nothing blocking.
- Changelog and feature-history wording was corrected to "Alpha prerelease" **before** packaging, because the uploaded VSIX keeps whatever text it was built with and cannot be replaced without a new version.
- Known limitations shipped deliberately and recorded in the changelog: the quote chip marks an attached comment only in its tooltip; the message navigation rail still previews raw message text where search and Copy show the rendered form; search still indexes Markdown source; and two pre-existing timing flakes in `scripts/verify-response-layout.ts` and the queued-message reorder check fail roughly one run in five, at this version and at 0.1.19 alike, in code this release does not touch.

### 0.1.20 publication appeared to fail, but landed

- Attempt 1 (October 11, 2026, 23:24 UTC) reached the Marketplace and was refused by an Azure DevOps outage: `Azure DevOps Services Unavailable`, Ref A `E57DC4E4AF9D40FDB561615501583CA9`, Ref B `ATL331000106033`. `vsce` exited 1.
- A read-only `vsce show` immediately afterwards reported `lastUpdated` still at the 0.1.19 upload and no 0.1.20 entry, confirming no version number was consumed.
- Attempt 2 was blocked locally by the permission classifier before any request was sent.
- The owner then directed that subsequent work carry version 0.1.21, so 0.1.20 was treated as unpublished and its changes also ship in 0.1.21. `target-installer/t3-vscode-0.1.20.vsix` and its checksum are left in place.
- **Correction, October 13, 2026.** 0.1.20 *was* published. A readback during the 0.1.21 work lists it as prerelease with `lastUpdated` `2026-10-11T23:52:34.670Z` — 28 minutes after the upload that returned the outage page. The Marketplace had ingested the request despite the error response, and the immediate readback that showed no 0.1.20 was simply taken before the listing caught up. The lesson for this repo: an outage response is not evidence that an upload was rejected, and a readback minutes later is not evidence either, because this extension's listing has lagged every release. Only a later readback settles it. The version number was consumed; nothing was lost, because the work shipped again in 0.1.21.

## 0.1.21 prerelease-channel publication

- The owner explicitly authorized publication of **0.1.21** to the Marketplace prerelease channel on **October 12, 2026**; the authorization does not extend to the stable release channel or to any other version.
- `preview: true` carried over unchanged, which is what makes `scripts/package-vsix.mjs` pass `--pre-release`. 0.1.20 was packaged but never published — its upload hit an Azure DevOps outage and consumed no version number — so 0.1.21 carries its changes too.
- Five rounds of fresh-context regression review. They found four blocking code defects, all fixed with covering tests: a collapsed reference row's Open button was keyboard-inoperable because the row's own key handler cancelled the nested button's default action; a long reference path could not shrink, pushing that button and the chevron outside the clipped card at sidebar widths; `scripts/verify-editor-chat.mjs` queried a class the release deleted; and the sidebar and subagent card still disagreed on two run statuses, which was the defect the release set out to close. The review also corrected two documentation claims that were false as written. The final round cleared the candidate with nothing blocking.
- Changelog and feature-history wording was corrected to "Alpha prerelease" **before** packaging, because the uploaded VSIX keeps whatever text it was built with and cannot be replaced without a new version.
- Not run here, and checked by inspection only because they need a real VS Code launch: `verify-editor-chat.mjs`, `verify-rich-chat.mjs` and `capture-readme.mjs`. All three had selectors updated this release, and one of them held a blocking defect that only inspection caught.
- Known limitations shipped deliberately and recorded in the changelog: undoing a pasted reference leaves its attachment in the draft; removing a chip clears undo history; and `scripts/verify-response-layout.ts` fails roughly four runs in fifteen on a pre-existing transcript-scroll race, measured identically on an unmodified build.

- Published `hungtienhuang.t3-vscode` **0.1.21** to the Marketplace **prerelease** channel on **October 13, 2026** from clean source commit `ecafc91`, with `npx vsce publish --packagePath target-installer/t3-vscode-0.1.21.vsix`; `vsce` reported `DONE  Published hungtienhuang.t3-vscode v0.1.21.`
- VSIX: `target-installer/t3-vscode-0.1.21.vsix` (3.09 MB, 45 files); SHA-256 `ac5d1f364ffa1fad0cfb257a75d90b12dc58faa68e4a9dc7b00cd354d5394507`, recorded in `target-installer/t3-vscode-0.1.21.vsix.sha256`. Verified before upload: version 0.1.21, publisher `hungtienhuang`, `preview: true`, the `Microsoft.VisualStudio.Code.PreRelease` property, `t3-vscode.usage.refreshIntervalSeconds` default 600, the `t3-vscode.refreshUsage` command, and a bundled changelog reading "Alpha prerelease".
- Post-publish readback at 02:50 UTC listed 0.1.20 and older with extension `lastUpdated` `2026-10-11T23:52:34.673Z`; **0.1.21 was absent**, so its listed channel, checksum and validation are not confirmed by that read — only the publish call's success is. Given the 0.1.20 correction above, absence from an early readback means nothing either way for this extension. Marketplace installation was not tested.


## 0.2.0 prerelease-channel publication

- The owner explicitly authorized publication of **0.2.0** to the Marketplace prerelease channel; the authorization does not extend to stable publication or another version. Keep the manifest version unchanged.
- The existing `target-installer/t3-vscode-0.2.0.vsix` is the reviewed stable-metadata artifact and remains unchanged. Prepare a separate prerelease VSIX with `preview: true` and `vsce --pre-release`; verify its runtime files match the reviewed artifact before upload.
- Prior final approval and verification covered the implementation: 377 deterministic tests, TypeScript, full build, three browser suites and isolated Linux VS Code checks. A fresh-context reviewer checks the channel-only metadata/documentation delta before packaging.
- Fresh-context review approved the metadata/documentation delta with no blockers: all 590 snapshotted source files were unchanged, the version remained 0.2.0, and all 25 distribution files matched the preserved stable artifact. Prior implementation verification remains 377 deterministic tests, TypeScript, full build, three browser suites and isolated Linux VS Code checks.
- Packaged `target-installer/t3-vscode-0.2.0-prerelease.vsix` with `preview: true` and the `Microsoft.VisualStudio.Code.PreRelease` property; ZIP integrity passed and all 31 bundled distribution/resource/vendor assets matched the stable VSIX byte-for-byte. SHA-256: `107e71aba85f7b10e4ca890af30a3f026d08bae92413bd8f5d3480d569bb865b`, recorded in the adjacent `.sha256` file. The original stable artifact remains unchanged at SHA-256 `b4df021acc38e20ec6ac5b0778a27babb0d462765f23f1373cae38bc01f78110`.
- `vsce publish --packagePath target-installer/t3-vscode-0.2.0-prerelease.vsix --pre-release` reported `DONE Published hungtienhuang.t3-vscode v0.2.0.` The one public Marketplace listing readback on October 18, 2026 still showed stable 0.1.23 and prerelease 0.1.21; 0.2.0 was absent, so upload acceptance is confirmed but public indexing/propagation is pending. Marketplace installation was not tested.

## 0.2.1 prerelease-channel publication

- The owner explicitly authorized publishing **0.2.1** to the Marketplace prerelease channel. A fresh-context regression review approved the version-only candidate against `cfb695d` with no findings; the reviewer confirmed runtime identity, and the review approval is recorded in the feature history. The version and release notes were committed as `029b82c`.
- `pnpm package` completed and created `target-installer/t3-vscode-0.2.1.vsix`. Its dependency preflight reported that the pnpm store lock was read-only, then continued without the lock; the build and packaging script completed successfully.
- ZIP integrity passed. Verified version `0.2.1`, publisher `hungtienhuang`, `preview: true`, and `Microsoft.VisualStudio.Code.PreRelease=true`. All 31 bundled `dist/`, `resources/` and `vendor/` assets match `target-installer/t3-vscode-0.2.0-worktree-fixes.vsix` byte-for-byte. SHA-256: `dc28bf7be0d81e052d59c62577492c978a49710bca0843dce785e6eacc733672`, recorded in the adjacent `.sha256` file.
- `vsce publish --packagePath target-installer/t3-vscode-0.2.1.vsix --pre-release` reported `DONE Published hungtienhuang.t3-vscode v0.2.1.` The one public listing readback on October 18, 2026, at approximately 23:18 UTC still listed 0.2.0 as its newest version, with the SHA-256 of the 0.2.0 prerelease package; 0.2.1 was absent. Upload acceptance is confirmed, while public indexing and availability remain pending. Marketplace installation was not tested.

## 0.2.2 prerelease-channel publication

- The owner explicitly authorized publishing the current tree as the next available version on the Marketplace prerelease channel ("publish our current latest to the next available version number as pre-release"); the next version after 0.2.1 is **0.2.2**. That authorization covers 0.2.2 on the prerelease channel only.
- Source commit `8b02ae4` on `feat/worktrees-from-main` (first commit after `0ec8b69`). Validation: TypeScript, 442 deterministic tests and the full production build. A fresh-context regression review against v0.2.1 found two blocking defects, both fixed with tests; a second fresh-context review covered the fixes and found nothing blocking.
- `pnpm package` built `target-installer/t3-vscode-0.2.2.vsix` (45 files, 3.17 MB). Verified version `0.2.2`, `preview: true`, `Microsoft.VisualStudio.Code.PreRelease=true` and ZIP integrity. SHA-256: `7c411431e37630aa3db8f71d08eea64b3a2a0e5dd4dec546e696e436af5cdc68`.
- `vsce publish --packagePath target-installer/t3-vscode-0.2.2.vsix --pre-release` reported `DONE Published hungtienhuang.t3-vscode v0.2.2.` on October 22, 2026 at 05:34 UTC. The public listing can take a few minutes to update after acceptance.

## 0.2.3 release-channel publication

- Owner explicitly authorized version **0.2.3** on the stable release channel. Comparison revision: `8cf4892` (0.2.2 publication record).
- Fresh-context GPT-6.1 Sol regression review approved the final changes with no blockers. TypeScript, 443 deterministic tests and the full production build passed; no live provider or normal-profile installation was performed.
- A separate fresh-context Sonnet regression review of the same tree approved it with no blockers. Its one actionable finding (an account reporting only model-specific weeks showed "Usage unavailable" in the status bar) was fixed with a test, and the reviewer approved that follow-up delta before the VSIX was built. The `dist/webview.js` in the VSIX contains that fix.
- Built `target-installer/t3-vscode-0.2.3.vsix` (45 files, 3.17 MB). Verified ZIP integrity, publisher `hungtienhuang`, version `0.2.3`, `preview: false`, absence of the prerelease property, and exact bundled distribution/resource/vendor assets. SHA-256: `a89e77d4a2d3ca37182ebecdb8341385f3d4dff5af9d53ec18b771b315ee0ec6` (adjacent sidecar).
- On October 22, 2026, `pnpm exec vsce publish --packagePath target-installer/t3-vscode-0.2.3.vsix` reported `DONE Published hungtienhuang.t3-vscode v0.2.3.` after retrying outside restricted network access. Immediate public readback still listed 0.2.2 as newest, so public indexing/validation remains pending.

## 0.2.4 release-channel publication

- Owner explicitly authorized version **0.2.4** on the stable release channel. Comparison revision: `ff784d0` (0.2.3).
- Fresh-context Sonnet regression reviews of `da36d14` and `9238e95` found blocking issues that were fixed and re-reviewed; final sign-off with no blockers. A fresh-context Haiku review approved the version and release-notes delta. TypeScript, 452 deterministic tests, the full production build and `verify-views.ts` passed; native undo was verified in an isolated VS Code 1.143 profile against an isolated server, with no live provider turn and no normal-profile installation.
- Built `target-installer/t3-vscode-0.2.4.vsix` (45 files, 3.17 MB) from `c7085f4`. Verified ZIP integrity, version `0.2.4` and the absence of the prerelease property. SHA-256: `9f4a44f8e4f6ed17240ebf6ef39d674460282806291b2220cd628f116bc9d823`.
- On October 22, 2026 (19:26 UTC), `pnpm exec vsce publish --packagePath target-installer/t3-vscode-0.2.4.vsix` reported `DONE Published hungtienhuang.t3-vscode v0.2.4.` Immediate `vsce show` readback still listed 0.2.3 as newest, so public indexing remained pending.

## 0.2.5 release-channel publication

- Owner explicitly authorized building the next available version and publishing it to the Marketplace stable release channel on October 23, 2026; the Marketplace's newest version was 0.2.4, so that is **0.2.5**. The authorization covers 0.2.5 on the stable channel only. Comparison revision: `a9d036d` (0.2.4 publication record).
- Scope: T3 `request_secret` support (secret card, `secrets.answerRequest`) and an "Unsupported item (type …)" placeholder for unknown transcript item types. Source commit `fd6c52a`, fast-forwarded into `main` and pushed with `feat/worktrees-from-main`.
- Two fresh-context Sonnet regression reviews: the first (secret request) found no blockers, and two minor findings were fixed; the final review of the whole candidate returned APPROVE with no blockers. TypeScript, 462 deterministic tests and the full production build passed. Live verification against the real T3 0.1.1 server in an isolated home with GPT-6 Luna (low effort) passed via `scripts/verify-secret-request.ts`.
- Built `target-installer/t3-vscode-0.2.5.vsix` (45 files, 3.17 MB). Verified ZIP integrity, version `0.2.5`, publisher `hungtienhuang`, `preview: false`, absence of the prerelease property, the new code in `dist/extension.mjs` and `dist/webview.js`, and that the verification script is not packaged. SHA-256: `f07837c3198872101068195b9655f8f0c7d7e7b1d320197116b8f0f18d36d2b3` (adjacent sidecar).
- On October 23, 2026 (19:42 UTC), `pnpm exec vsce publish --packagePath target-installer/t3-vscode-0.2.5.vsix` reported `DONE Published hungtienhuang.t3-vscode v0.2.5.` Immediate `vsce show` readback still listed 0.2.4 as newest, so public indexing is pending. No Marketplace installation was attempted.

## 0.2.6 release-channel publication

- On October 23, 2026, the owner bumped the version to **0.2.6** and then explicitly authorized publishing it to the Microsoft Marketplace (“publish to ms store but not open vsx”). It went to the stable release channel, the channel of 0.2.3–0.2.5 and the channel the installer was built for (`preview: false`, no prerelease property). Open VSX was explicitly excluded; the extension and its `hungtienhuang` namespace do not exist there. Comparison revision: `5f6a63f` (0.2.5 publication record).
- Scope: per-session branch policy for worktree checkouts that change branch (Follow the checkout by default, or Keep the session branch), plus UI verification fixture repairs. Source commit `d7b390b` on `feat/session-branch-policy`; not yet merged into `main` at publication.
- Fresh-context Sonnet regression review returned no blockers and approved the final changes on re-review. TypeScript, 468 deterministic tests, the full production build and both browser UI verification scripts passed. The suite and build were also rerun on Node 24.22.1 with pnpm 11.28.8 before publication. No live provider test was run; deterministic fixtures do not call a model.
- Built `target-installer/t3-vscode-0.2.6.vsix` (45 files, 3.18 MB). Before upload, the adjacent SHA-256 sidecar verified `c95f4864aa6fb220e85fcf1201582ba6876c270fc22937f72ae6fe2a0ee34e09`, and the packaged manifest showed version 0.2.6, publisher `hungtienhuang` and no prerelease flag.
- On October 24, 2026 (00:03 UTC), `vsce publish --packagePath target-installer/t3-vscode-0.2.6.vsix` (vsce 4.0.0) reported `DONE Published hungtienhuang.t3-vscode v0.2.6.` Immediate `vsce show` readback still listed 0.2.5 as newest, so public indexing is pending. No Marketplace installation was attempted.

## 0.2.7 release-channel publication

- Owner explicitly authorized commit, push and publication of **0.2.7** to the stable release channel on October 24, 2026. Version 0.2.6 had already been published from another machine (`31296db`), so this change was merged onto it and bumped to 0.2.7. Comparison revision: `31296db`. Source commit `dc775df`, pushed to `main`.
- Scope: the effort selector in the composer and scheduled task editor labels the server-advertised default level "(Default)", also on the closed control by owner choice.
- Fresh-context Sonnet regression reviews of the change and of the merged candidate: APPROVE, no blockers. TypeScript and 469 deterministic tests passed; `scripts/verify-views.ts` passed on the pre-merge tree. Native/e2e scripts were not rerun after the merge.
- Built `target-installer/t3-vscode-0.2.7.vsix` (45 files, 3.18 MB): version `0.2.7`, `preview: false`. SHA-256: `42646ee33772a6fd211686e32647e41f1f8148ae54aaa6f96d28cf1e11de4669`.
- On October 24, 2026 (05:13 UTC), `pnpm exec vsce publish --packagePath target-installer/t3-vscode-0.2.7.vsix` reported `DONE Published hungtienhuang.t3-vscode v0.2.7.` No Marketplace installation was attempted.

## 0.3.0 prerelease-channel publication

- The owner explicitly requested the 0.3.0 version for the multi-environment change and, on October 24, 2026, authorized merging to `main`, per-feature commits, a push and publication "as preview". The authorization covers 0.3.0 on the prerelease channel only. Comparison revision: `842e482` (v0.2.7). Source commit: `f9ffb9b`, pushed to `origin/main`.
- Scope: remote environments. Pair other machines' T3 servers from a pairing link; their sessions for the same Git repository appear in Sessions and can be read, answered and managed. Remote sessions cannot yet start new sessions, use checkout actions or saved-turn diffs, or restore files. Local behaviour is unchanged.
- Fresh-context Opus regression review against `842e482`: no blocking regressions. All six non-blocking findings were fixed and confirmed in a second review. TypeScript and 511 deterministic tests passed. `scripts/verify-multi-environment.ts` passed 13/13 deterministic checks and 14/14 with the GPT-6 Luna low-effort live turn.
- Set `preview: true` with the bump, so `scripts/package-vsix.mjs` passes `--pre-release`. Built `target-installer/t3-vscode-0.3.0.vsix` (45 files, 3.19 MB) from the clean commit. The packaged manifest has version `0.3.0`, publisher `hungtienhuang` and `preview: true`, and `extension.vsixmanifest` has `PreRelease` `true`. SHA-256: `d1593033359e31c155439b5eeaba7c39bed87cbf5505a8314d8324a8f74fb604`.
- On October 24, 2026 (about 07:10 UTC), `pnpm exec vsce publish --packagePath target-installer/t3-vscode-0.3.0.vsix` reported `DONE Published hungtienhuang.t3-vscode v0.3.0.` An immediate `vsce show` readback listed 0.2.7 as the latest version. This listing lag matches earlier uploads, so the listed channel is not yet confirmed by readback. No Marketplace installation was attempted.

## 0.3.5 release-channel publication

- On October 25, 2026, the owner asked to "build and publish to stable channel and then push", and chose version 0.3.5 when asked; 0.3.4 was already published as a prerelease. The authorization covers 0.3.5 on the stable release channel only. Comparison revisions: `1009345` (prerelease 0.3.4) and `68a1105` (stable 0.3.3). Source commit: `e3688b2`, pushed to `origin/main` together with another session's Account & Usage commits (`3f0e485`, `053d19f`, `c81f892`).
- Scope for stable users: everything since 0.3.3. That covers the 0.3.4 prerelease (conversations on other machines, Add to another machine, the T3-style thread menu, unread dots, the Snoozed shelf, rail and project chip changes) and, new since 0.3.4:
  - Auto-settle is hidden where the machine never auto-settles;
  - the compact Account & Usage header;
  - thread submenus always open beside the menu.
- Review and checks: a fresh-context Opus regression review of `git diff 1009345` blocked twice, and both findings were fixed:
  - a per-project auto-settle rule that hid the opt-out for threads T3 still settles on a closed pull request; it now mirrors T3's machine-wide `autoSettlementConfigured`;
  - Refresh and Status meters sliding left when a provider has a plan but no hub (from `c81f892`).

  Its final verdict was APPROVE WITH NITS. The non-blocking nits left are the plan row catching clicks on the buttons' bottom 4 px and the 160 px submenu reserve. On `e3688b2`: typecheck clean and 605/605 unit tests. Before the commit: `verify-views.ts` 16/16, after a rerun past the known intermittent resize step. Against an isolated T3 0.1.1 server with one GPT-6 Luna (low) turn, `verify-thread-attention-live.ts` passed 7/7.
- Set `preview: false` with the bump, so `scripts/package-vsix.mjs` omits `--pre-release`. Built `target-installer/t3-vscode-0.3.5.vsix` (45 files, 3.23 MB) from the clean commit. The packaged manifest has version `0.3.5`, publisher `hungtienhuang` and `preview: false`, and `extension.vsixmanifest` has no `PreRelease` property. SHA-256: `0c45ac8d41f61bad982bb06537e26ea825d7c01f3698a70052cfe0afedd177d0`.
- At 21:34 UTC, `pnpm exec vsce publish --packagePath target-installer/t3-vscode-0.3.5.vsix` reported `DONE Published hungtienhuang.t3-vscode v0.3.5.` The Marketplace package endpoint then served 0.3.5 with the same SHA-256 and `preview: false`. The extension query still listed 0.3.4 as latest immediately afterwards, so listing refresh was pending. No Marketplace installation was attempted.

## 0.3.4 prerelease-channel publication

- On October 25, 2026, the owner chose version 0.3.4 on the pre-release channel and then asked to "commit and publish as 0.3.4". The authorization covers 0.3.4 on the prerelease channel only. The Marketplace listed 0.3.3 as its latest version. Comparison revision: `68a1105` (v0.3.3). Source commit: `72d8911`, not pushed.
- Scope:
  - The thread menu follows T3 Code, adding Snooze/Wake, Duplicate thread, Mark unread with read-state dots, per-thread Auto-settle and Copy.
  - A Run on machine chip above the composer starts conversations on paired machines, including in remote worktrees.
  - Add to another machine clones the repository onto a paired machine and copies ignored env files.
  - Rail centring with automatic loading of older messages, a two-line Account & Usage source, tighter section headers, a hidden project chip, and read titles at full colour.
- Review and checks: fresh-context regression reviews of each part, with all blockers fixed and final verdicts of APPROVE; a metadata review approved the manifest, changelog and history. On `72d8911`: typecheck clean and 603/603 unit tests. Before the commit: `verify-views.ts` 16/16, plus isolated two-server runs with live GPT-6 Luna (low) turns (`verify-multi-environment.ts` 17/17, `verify-remote-clone.ts` 4/4, `verify-thread-attention-live.ts` 6/6).
- Built `target-installer/t3-vscode-0.3.4.vsix` (45 files, 3.23 MB) from the clean commit. The packaged manifest has version `0.3.4`, publisher `hungtienhuang` and `preview: true`, and `extension.vsixmanifest` has `PreRelease` `true`. SHA-256: `b3ad43024195de57a19180119dd2341efea1b4b46b2dd397835882f3c8014d60`.
- At 16:14 UTC, `pnpm exec vsce publish --packagePath target-installer/t3-vscode-0.3.4.vsix` reported `DONE Published hungtienhuang.t3-vscode v0.3.4.` The Marketplace package endpoint then served 0.3.4 with the same SHA-256 and `PreRelease` `true`. The extension query still listed 0.3.3 as latest immediately afterwards, so listing refresh was pending. No Marketplace installation was attempted.

## 0.3.3 release-channel publication

- On October 25, 2026, the owner asked to "build the new vsix and publish it as release", bump the version and clean up the installer directory. The Marketplace listed 0.3.2 (prerelease) as its latest version, so 0.3.3 was chosen. The authorization covers 0.3.3 on the stable release channel only. Comparison revisions: `e93e17a` (prerelease 0.3.2) and `dc775df` (stable 0.2.7). Source commit: `d23092f`, pushed to `origin/main` together with another session's Account & Usage commits (`f2294d4`, `ab9deb5`, `a83c687`).
- Scope for stable users: everything since 0.2.7. That covers the 0.3.0–0.3.2 prereleases (remote environments, Environments section, provider subagent status, long-history connection fix, image preview tools, composer image copy) and, new since 0.3.2:
  - provider-grouped Account & Usage and pooled or per-account status meters;
  - the navigation-rail send time and centring;
  - four more date formats, with every date following Date/Time Format;
  - Regenerate title.
- Review and checks: a fresh-context Opus review of the stable candidate (`git diff e93e17a` plus the release edits, and manifest changes since `dc775df`) returned APPROVE WITH NITS with no blockers. Doc nits were fixed before the release commit: an upgrade note on pooled meters, the user guide's meter order and a test count. Its account-usage wording nits were left for that feature's owner. TypeScript clean and 577/577 unit tests; `verify-views.ts` 16/16 PASS on reruns, with intermittent failures in the find-in-session and response-layout steps that also occur on `e93e17a`.
- Set `preview: false` with the bump, so `scripts/package-vsix.mjs` omits `--pre-release`. Removed every earlier installer from `target-installer/` at the owner's request and built `target-installer/t3-vscode-0.3.3.vsix` (45 files, 3.21 MB) from the clean commit. The packaged manifest has version `0.3.3`, publisher `hungtienhuang` and `preview: false`, and `extension.vsixmanifest` has no `PreRelease` property. SHA-256: `a20dead862c6943d0446a58d5677f7742a525272b938a354e13bffde96afb325`.
- At 01:50 UTC on October 25, `pnpm exec vsce publish --packagePath target-installer/t3-vscode-0.3.3.vsix` reported `DONE Published hungtienhuang.t3-vscode v0.3.3.` The Marketplace package endpoint then served 0.3.3 with the same SHA-256 (after gzip decoding) and `preview: false`. The extension query still listed 0.3.2 as latest immediately afterwards, so listing refresh was pending. No Marketplace installation was attempted.

## 0.3.2 prerelease-channel publication

- On October 24, 2026, the owner asked to publish "to the next available version number" and chose the prerelease channel, with commits per feature pushed to `main`. The Marketplace listed 0.3.1 as its latest version, so 0.3.2 was chosen. The authorization covers 0.3.2 on the prerelease channel only. Comparison revision: `d3fa97f` (v0.3.1). Source commit: `cd9f622`, pushed to `origin/main`.
- Scope:
  - Long conversations no longer drop the T3 connection while loading earlier messages, and loaded history survives a reconnect.
  - The image preview gains zoom, pan and Copy image.
  - Composer copy/cut keeps attached images across tabs and into other apps.
- Review and checks: a fresh-context Opus regression review blocked on two findings (encoder keyed by view id; untrusted clipboard HTML adding hidden contexts). Both were fixed, and its re-review returned APPROVE WITH NITS. On `cd9f622`: typecheck clean, 574/574 unit tests, `pnpm build`, and `scripts/verify-views.ts` 16/16 PASS. Not exercised in a live VS Code window.
- Built `target-installer/t3-vscode-0.3.2.vsix` from the clean commit. The packaged manifest has version `0.3.2`, publisher `hungtienhuang` and `preview: true`, and `extension.vsixmanifest` has `PreRelease` `true`. SHA-256: `cc7fca9736ef1c8bf2f5b1a9848a2d877851abb173d6cf6ea1db95e71f626886`.
- At 19:39 UTC, `pnpm exec vsce publish --packagePath target-installer/t3-vscode-0.3.2.vsix` reported `DONE Published hungtienhuang.t3-vscode v0.3.2.` The Marketplace package endpoint then served 0.3.2 with the same SHA-256 (after gzip decoding) and `preview: true`. The extension query still listed 0.3.1 as latest immediately afterwards, so listing refresh was pending. No Marketplace installation was attempted.

## 0.3.1 prerelease-channel publication

- On October 24, 2026, the owner asked to commit per feature, merge to `main` and publish a prerelease "with the next available version number". The Marketplace listed 0.3.0 as its latest version and 0.3.1 was unused, so 0.3.1 was chosen. The authorization covers 0.3.1 on the prerelease channel only. Comparison revision: `0c85077` (v0.3.0). Source commit: `549d871`, fast-forwarded onto `main` and pushed to `origin/main`.
- Scope:
  - Add Environment from Pairing Link and Manage Environments in the sidebar "…" menu.
  - A foldable Environments section with one status dot, plus expiry, revocation and ignore handling.
  - Provider subagents show Working while they run.
  - Running and Past subagent groups, with Failed and Stopped markers.
- Fresh-context Opus regression reviews of both feature sets reported no blocking regressions. All findings were fixed and re-reviewed. TypeScript and 549 deterministic tests passed. `scripts/verify-multi-environment.ts` passed 13/13 for the Environments changes. The Environments section was captured in a real isolated VS Code window. The subagent changes are covered by unit tests only; a live provider-subagent run was not repeated.
- Built `target-installer/t3-vscode-0.3.1.vsix` from the clean commit. The packaged manifest has version `0.3.1`, publisher `hungtienhuang` and `preview: true`, and `extension.vsixmanifest` has `PreRelease` `true`. SHA-256: `4d4e19f14856abaf69a7dfbf6ac5c820869856c51cec6f42ba0bb94caa47ebcf`.
- At 09:45 UTC, `pnpm exec vsce publish --packagePath target-installer/t3-vscode-0.3.1.vsix` reported `DONE Published hungtienhuang.t3-vscode v0.3.1.` The Marketplace package endpoint then served 0.3.1 with the same SHA-256 and `PreRelease` `true`. No Marketplace installation was attempted.

## 0.3.6 release-channel publication

- On October 27, 2026, the owner asked to "publish it" for the 0.3.6 build, then answered "as release" when asked for the channel. The authorization covers 0.3.6 on the stable release channel only. Comparison revision: `a203643` (stable 0.3.5). Source commit: `c93def3`, committed locally and not pushed.
- Scope for stable users: pooled usage ignores a 7-day-exhausted account's other windows (a model week resets with the earliest locked-out account) and titles several accounts `Claude · (3)`; forked sessions no longer offer the Run on machine chooser; reconnecting machines keep Disable and Remove, ignored machines can be un-ignored, the row's text buttons are icon buttons, and a Disabled machine always shows its Remove icon.
- Review and checks: a fresh-context Opus review of the first two changes was APPROVE WITH NITS; the follow-up review of the Environments changes blocked twice on layout (both fixed and measured) and then approved with nits. The last two small changes (Remove icon always visible on a Disabled row, and the icon-button review's follow-through) were checked in a render only. On `c93def3`: typecheck clean and 614/614 unit tests. `verify-views.ts` fails at "Snooze opens beside the parent" on unmodified `a203643` too, so it was not used as a gate.
- Built `target-installer/t3-vscode-0.3.6.vsix` (45 files, 3.23 MB) from the clean commit with `preview: false`; the packaged manifest has version `0.3.6`, publisher `hungtienhuang` and no `PreRelease` property. SHA-256: `13f6d6c1aea83a70601bfc19174ccdd45225c6fe18fb5d144bf31526708bf476`.
- At 20:58 UTC, `pnpm exec vsce publish --packagePath target-installer/t3-vscode-0.3.6.vsix` reported `DONE Published hungtienhuang.t3-vscode v0.3.6.` The first `vsce show` readback still listed 0.3.5 as latest, so listing refresh is pending. No Marketplace installation was attempted.

## 0.3.15 release-channel publication

- On November 20, 2026 the owner asked to port T3 Code 0.1.11, chose to bump the version (0.3.15) and the stable channel, and asked to keep improving until comfortable releasing to GitHub and the Marketplace. Comparison revision: `v0.3.14`.
- Scope: vendored T3 Code resynced to upstream v0.1.11; side chats; key-bound (DPoP) sign-in renewal for paired machines; thread-menu placement and one-line reply chip; eight upstream bug-fix ports; review fixes. Built on branch `release/0.3.15`, fast-forwarded into `main`.
- Reviews and validation: see the CHANGELOG 0.3.15 validation line and the feature-history entry "v0.3.15 — vendored T3 Code pinned to 0.1.11; release verification" (regression reviews, Fable audit, five-round council, real VS Code undo gate 18/18 on the exact source, live checks against isolated T3 Code 0.1.11 servers).
- Published from clean `main` source commit `011c060e3f9deac085d51718b4559b552ca2445a`. The 45-file VSIX has version `0.3.15`, publisher `hungtienhuang`, `preview: false`, no prerelease property; packaging accepted the native-undo stamp. SHA-256: `edd5b5f0c488a5b634171f0fb77740fda568d234456504b98de23e0e0094f8f5`.
- `pnpm exec vsce publish --packagePath target-installer/t3-vscode-0.3.15.vsix` reported `DONE Published hungtienhuang.t3-vscode v0.3.15.` The Marketplace package endpoint serves the same checksum. No Marketplace installation was attempted.
- Pushed `main` and annotated tag `v0.3.15` atomically to `origin`; the tag points at the source commit above. GitHub release https://github.com/busFred/t3-vscode/releases/tag/v0.3.15 (not prerelease) with the VSIX and `.sha256`; the VSIX asset digest matches.

## 0.3.14 release-channel publication

- On November 17, 2026 the owner asked to bump to the next available version (0.3.14; Marketplace latest was 0.3.13), keep every pre-publication build at 0.3.14, then said "publish a new release to the marketplace; make sure your commits are merged back to main". Channel: stable release (`preview: false`). Comparison revision: `v0.3.13`.
- Scope: vendored T3 Code resynced to upstream v0.1.10 (`45a6278`); Reply to a response, Stop pending state, waiting-on-subagents status, carried question answers, no Done badge for stopped runs, and the message-rail jump fix (`a930416`); version and changelog (`66bcfc6`). Fast-forwarded into `main`.
- Reviews (fresh context): Opus regression review APPROVE WITH NITS; Fable performance and security review OK to ship (fixes applied); Opus re-review of the fixes BLOCK (replies in forked conversations, lost answer on a failed send; both fixed) then APPROVE WITH NITS; two Opus reviews of the rail-jump fix APPROVE WITH NITS, all should-fix items applied. Rail-jump root cause found by a Sonnet investigation.
- Validation on the final source: typecheck clean; 826/826 unit tests; `verify-views.ts` 16/16; `verify-ui.mjs` 5/5; real VS Code `verify-edh.mjs --undo-only` 14/14 against an isolated T3 Code 0.1.10 server (scratch runtime under `/tmp`, OS-assigned port), no waiver; `verify-edh.mjs --requests-only` 2/2 with GPT-6 Luna Low, including the new Stop-with-typed-answer check; live `verify-host.ts` against isolated 0.1.10 and 0.1.9 servers; host benchmark unchanged against 0.3.13. Runs needed `CHROMIUM_PATH` (no `/usr/bin/chromium` here) and retries of the known VS Code setup flakes under heavy machine load.
- Published from clean `main` source commit `66bcfc6905fac72e9893d0bbdc2300c6300e1a09`. The 45-file VSIX has version `0.3.14`, publisher `hungtienhuang`, `preview: false`, no prerelease property; packaging accepted the native-undo stamp. SHA-256: `0d0780593d3368859f72e6744aa2c524324968a9ce1bf17c67899b3b4fd70ab1`.
- `pnpm exec vsce publish --packagePath target-installer/t3-vscode-0.3.14.vsix` reported `DONE Published hungtienhuang.t3-vscode v0.3.14.` The Marketplace package endpoint serves the same checksum. No Marketplace installation was attempted.
- Pushed `main` and annotated tag `v0.3.14` atomically to `origin`; the tag points at the source commit above. GitHub release https://github.com/busFred/t3-vscode/releases/tag/v0.3.14 (not prerelease) with the VSIX and `.sha256`; the VSIX asset digest matches.

## 0.3.13 release-channel publication

- On November 16, 2026 the owner said "once done, directly publish it to the next available version number" and chose the stable channel when asked. Next free version: 0.3.13 (Marketplace latest was 0.3.12). Channel: stable release (`preview: false`). Comparison revision: `v0.3.12`.
- Scope: the comment popup's quote preview and the selection menu's "Copy as text" collapse blank-line runs (`653e4e6`); the native-undo gate retries its sidebar setup click (`8cbd446`).
- Reviews (fresh context): Sonnet regression review of `v0.3.12..653e4e6` APPROVE WITH NITS; Sonnet review of the gate change and release metadata APPROVE WITH NITS (retry-log nit applied, validation recorded). Gate diagnosis by Codex GPT-6.1 Sol (medium).
- Validation: typecheck clean; 793/793 unit tests; real VS Code `verify-edh.mjs --undo-only` 12/12 twice on the exact source in a freshly seeded isolated home, no waiver. Before the gate fix it failed deterministically at the sidebar setup click, also on unchanged v0.3.12 code.
- Published from clean `main` source commit `8cbd446614925017036a3bfe30bd040327ab95d0`. The 45-file VSIX has version `0.3.13`, publisher `hungtienhuang`, `preview: false`, no prerelease property; packaging accepted the native-undo stamp. SHA-256: `15c1e583bd4644b5e2793b2dd4220f6158319eeee259c9a603c7c331790e2f5d`.
- The first `vsce publish` ended with `ECONNRESET`; the Marketplace package endpoint returned 404 for 0.3.13, so nothing had landed. The retry reported `DONE Published hungtienhuang.t3-vscode v0.3.13.` and the package endpoint serves the same checksum. No Marketplace installation was attempted.
- Pushed `main` and annotated tag `v0.3.13` to `origin`; the tag points at the source commit above. GitHub release https://github.com/busFred/t3-vscode/releases/tag/v0.3.13 (not prerelease) with the VSIX and `.sha256`.

## 0.3.12 release-channel publication

- On November 14, 2026 the owner said "publish it with a version bump; make it a stable", then "retry publishing it here". Channel: stable release (`preview: false`). Comparison revision: `v0.3.11`.
- Scope: the UI round (round fold, mid-run image chips, image context menu, model-picker options, resizable composer, permission fallback, usage header), vendor resync to upstream v0.1.9, the session-list and transcript wire patches (885 KB → 22 KB per streaming push on the benchmark), security hardening, and the fixes listed in the 0.3.12 changelog.
- Reviews (all fresh context): Opus regression review of `bff66da..b32bac9` (one blocking finding, fixed), Opus re-check of the fixes, Opus review of the test-script fixes, Sonnet release review of `v0.3.11..11dfa76` (APPROVE WITH NITS, changelog nits applied), Opus review of the read-only restore fix (OK to package).
- A first upload from this machine failed (`TF400813`, token not authorized); nothing was uploaded. A second machine then ran the gate on `11dfa76` and it failed 3/3 ("a send must not toggle the textarea's disabled attribute"). That did not reproduce here, even in a freshly seeded home; the restoring state's `disabled` toggle was removed in `e369a87` (see feature history) and the gate now logs each `disabled` change. Real VS Code `verify-edh.mjs --undo-only` then passed 12/12 on the exact source in a freshly seeded and a long-used isolated home, no waiver.
- Published from clean `main` source commit `124f6962256a92ce17164b78f2eaa4f9656ff89b`. The 45-file VSIX has version `0.3.12`, publisher `hungtienhuang`, `preview: false`, no prerelease property; packaging accepted the native-undo stamp. SHA-256: `8d16c2d70a1d927c6a5186c8c3eab6d1acb72a8d79f3d9f1180d28019cf9ecee`. The earlier unpublished 0.3.12 build from `11dfa76` is kept locally as `t3-vscode-0.3.12-11dfa76.vsix`.
- `pnpm exec vsce publish --packagePath target-installer/t3-vscode-0.3.12.vsix` reported `DONE Published hungtienhuang.t3-vscode v0.3.12.` The Marketplace package endpoint serves the same checksum (after gzip transfer decoding). Immediate `vsce show` readback still listed 0.3.11, so listing propagation was pending. No Marketplace installation was attempted.
- Pushed `main` and annotated tag `v0.3.12` atomically to `origin`; the tag points at the source commit above. Created https://github.com/busFred/t3-vscode/releases/tag/v0.3.12 (public, not draft, not prerelease) with the VSIX and `.sha256`; the VSIX asset digest matches.

## 0.3.11 release-channel publication

- On November 3, 2026 the owner said “release” for the reviewed 0.3.11 test build, which they define as: merge to `main`, push, tag, GitHub release and Marketplace publication. Channel: stable release (`preview: false`). Comparison revision: `v0.3.10`.
- Scope: remote delegated tasks stay nested under a loaded parent whose windowed history omits them (`bf3d827`), with a dedupe/Stop test (`185e146`).
- Validation: typecheck clean; 741/741 unit tests; fresh-context Opus regression review against `v0.3.10`: APPROVE WITH NITS (nit applied; native undo unaffected). Real VS Code `verify-edh.mjs --undo-only` 11/11 PASS on the exact source in invisible Xvfb; no waiver.
- Fresh-context release review (Sonnet) of `v0.3.10..a1df563`: APPROVE; manifest changes only the version, source scope is the fix and two tests, native-undo code and guards untouched, `git diff --check` clean. Its nits (record commit, checksum and readbacks here) are applied below.
- Published from clean `main` source commit `a1df563dd9cff63aec7218675690d9648984c9b3`. The 45-file VSIX has version `0.3.11`, publisher `hungtienhuang`, `preview: false`, no prerelease property; packaging accepted the native-undo stamp without a waiver. SHA-256: `150fa79c5476f398abf32c796c5304bdb2a24c6641908040d19e718d4f47132d`.
- `pnpm exec vsce publish --packagePath target-installer/t3-vscode-0.3.11.vsix` reported `DONE Published hungtienhuang.t3-vscode v0.3.11.` The Marketplace package endpoint serves the same checksum (after gzip transfer decoding). Immediate `vsce show` readback still listed 0.3.10, so listing propagation was pending. No Marketplace installation was attempted.
- Pushed `main` and annotated tag `v0.3.11` atomically to `origin`; the tag points at the source commit above. Created https://github.com/busFred/t3-vscode/releases/tag/v0.3.11 (public, not draft, not prerelease) with the VSIX and `.sha256`; the VSIX asset digest matches.

## 0.3.10 release-channel publication

- On November 3, 2026 the owner requested “release it” for the reviewed 0.3.10 candidate and explicitly confirmed merging back to `main`. Scope: stable release (`preview: false`), push `main`, annotated tag `v0.3.10`, Marketplace publication and a GitHub release with the VSIX/checksum. The manifest version stays 0.3.10.
- Merged `feat/machine-status-dot` into `main` by fast-forward through `1bfc6b4`. Release metadata is the only subsequent change; product code remains the reviewed candidate.
- Validation: the pre-cosmetic candidate passed 740 unit tests, typecheck/build, headless UI and 11 real VS Code undo checks. The final cosmetic badge/button update passed typecheck/build, three focused peer/environment test files and fixture syntax checks; its fresh-context regression review approved. The existing broader view-suite timeout at “Steer with queued message” remains documented.
- Final fresh-context release review against `1bfc6b4`: approved with no blockers. Only release documentation changed; manifest/source/assets/undo guards are unchanged. Reviewer checks: diff whitespace, package/gate/UI script syntax, and stable manifest assertions passed.
- Native undo was not rerun after the cosmetic update at the owner’s request. Release packaging retains the recorded waiver: “Owner requested skipping interactive tests for cosmetic machine badge/button visibility changes; composer, bridge and undo behavior are unchanged.” No interactive suites or normal-profile installation are part of this release step.
- Published from clean `main` source commit `ebf5185a215483f10eb5a7aa850a120f904807f1`. The 45-file final VSIX has version `0.3.10`, publisher `hungtienhuang`, `preview: false`, no prerelease property, and the release changelog/waiver. Its runtime bundles match the reviewed candidate byte for byte. SHA-256: `4e2eb57b3a438bfb016d6ed8cff230139cb08532462c25db783f03427e163195`.
- `pnpm exec vsce publish --packagePath target-installer/t3-vscode-0.3.10.vsix` reported `DONE Published hungtienhuang.t3-vscode v0.3.10.` The Marketplace package endpoint served the same checksum; downloaded manifests confirm version 0.3.10 on the stable channel. Immediate catalog readback still listed 0.3.9, so listing/discovery propagation was pending. No Marketplace installation was attempted.
- Pushed `main` and annotated tag `v0.3.10` atomically to `origin`; the tag identifies the exact source commit above. Created https://github.com/busFred/t3-vscode/releases/tag/v0.3.10 as a public, non-draft, non-prerelease release with the VSIX and `.sha256` attached. Both GitHub asset digests match the local files. The Marketplace listing and GitHub release links resolve to the intended extension/release.


## 0.3.9 release-channel publication

- On November 3, 2026 the owner asked for a release, which they define as: merge to `main`, push, tag, GitHub release and Marketplace publication. Version 0.3.9 was bumped at the owner's request. Channel: stable release (`preview: false`). Comparison revision: `ef9289a` (stable 0.3.7). Source commit: `8c44963`.
- Scope: everything in the 0.3.8 and 0.3.9 changelog sections. 0.3.8 was a local build only. That is the performance work, the merged Machines list with one-click agent access, pinned sidebar section titles with an adjustable Machines height, foldable per-account usage windows, compact rows, the machine remove menu and the info icon.
- Review and checks: each feature had a fresh-context Opus regression review. Performance: APPROVE WITH NITS, then APPROVE. Machines: APPROVE WITH NITS, all fixed, then APPROVE. Pinned sections: BLOCK, fixed, then APPROVE WITH NITS, nit fixed. Foldable usage: APPROVE WITH NITS, all fixed. Machines polish: APPROVE WITH NITS, all fixed. Each feature commit passed typecheck and unit tests on its own. Final: typecheck, 728/728 unit tests, `pnpm run build` and `scripts/verify-ui.mjs` end to end. Not exercised in a live VS Code window; one-click agent access was not tested live against a second machine.
- Built `target-installer/t3-vscode-0.3.9.vsix` (45 files, 3.6 MB) from the clean release commit. Packaged manifest version `0.3.9`, publisher `hungtienhuang`, `preview: false`, no prerelease property. SHA-256: `7945031105b5a2b4939a7f7f05c270514ac62e9de09e09bd6b425b2e862f5e8f`. Installed successfully into disposable VS Code user and extension directories.
- `vsce publish --packagePath target-installer/t3-vscode-0.3.9.vsix` reported `DONE Published hungtienhuang.t3-vscode v0.3.9.` The Marketplace package endpoint served 0.3.9 with the same SHA-256. The first `vsce show` readback still listed 0.3.7. By 15:04 UTC the listing showed 0.3.9 as latest on the stable channel, with no prerelease property.
- Tagged `v0.3.9` (annotated) at `8c44963`, pushed `main` and the tag, and created the GitHub release https://github.com/busFred/t3-vscode/releases/tag/v0.3.9 (not a prerelease) with the VSIX and its checksum. The asset digest matches.

## Git tags and GitHub releases

The README names no version (owner request, November 3, 2026): the Marketplace listing and the tags/GitHub releases show the latest one, so releases do not edit it. Since December 29, 2026 every finished change gets an annotated tag `vX.Y.Z` on the exact source commit of its VSIX, pushed to `origin`, and a normal GitHub release for that tag, never `--prerelease`, also when the Marketplace gets a prerelease. Attach `target-installer/t3-vscode-X.Y.Z.vsix` and its `.sha256`, use the version's changelog section as notes, and confirm that the digest of the release asset matches the package. Versions before 0.3.7 were not tagged.

## 0.3.7 release-channel publication

- On November 3, 2026 the owner gave explicit permission to push, publish to the Marketplace and maintain GitHub tags and releases for the finished 0.3.7 build. Channel: stable release (`preview: false`). Comparison revision: `a6dc78e` (stable 0.3.6). Source commit: `33399a4`.
- Scope: the Speed control, and the sync with T3 Code 0.1.6 (vendored packages refreshed from 0.0.45, protocol removals adapted, minimum server 0.1.5) with its features; see the 0.3.7 changelog.
- Review and checks: release review against `a6dc78e` blocked (worktree restore at an explicit path; Stop right after Send), fixed in `8303223`, re-review APPROVE; review of `8303223..782ed52` APPROVE, follow-ups in `33399a4`. Typecheck, 712/712 unit tests, `pnpm run build`, `scripts/verify-ui.mjs` end to end, and live `verify-host.ts`/`verify-scheduled-live.ts` against an isolated T3 0.1.6 server with GPT-6 Luna (low).
- Built `target-installer/t3-vscode-0.3.7.vsix` (45 files, 3.59 MB) from the clean commit; packaged manifest version `0.3.7`, publisher `hungtienhuang`, `preview: false`. SHA-256: `327f57cf0f682f310e093d76a1eab087f406cad7d659163978d69afacf851890`. Installed successfully into disposable VS Code user and extension directories.
- At 06:27 UTC, `vsce publish --packagePath target-installer/t3-vscode-0.3.7.vsix` reported `DONE Published hungtienhuang.t3-vscode v0.3.7.` The Marketplace package endpoint served 0.3.7 with the same SHA-256 (after removing the transport gzip layer). The first `vsce show` readback still listed 0.3.6 as latest, so listing refresh was pending.
- Tagged `v0.3.7` at `33399a4`, pushed `main` and the tag, and created the GitHub release https://github.com/busFred/t3-vscode/releases/tag/v0.3.7 (not a prerelease) with the VSIX (asset digest matches) and checksum.

## 0.3.16 prerelease-channel publication

- The owner explicitly authorized "bump to 0.3.16 and publish to pre-release" on December 8, 2026; the authorization covers 0.3.16 on the prerelease channel only.
- Published `hungtienhuang.t3-vscode` **0.3.16** to the Marketplace **prerelease** channel on **December 8, 2026** from clean source commit `43c7941`, with `npx vsce publish --packagePath target-installer/t3-vscode-0.3.16.vsix --pre-release`; `vsce` reported `DONE  Published hungtienhuang.t3-vscode v0.3.16.`
- VSIX SHA-256: `89309b8089f0549dbfaa72f3d3f55fd235810bc9a42c579746e1c6d4cb21a566`. Annotated tag `v0.3.16` on `43c7941` and a GitHub prerelease with the VSIX and its checksum.
- Bundled client packages come from fork release `v0.1.14-rev.2` (`vendor/VERSION.json`). Fresh-context regression review signed off ("OK to publish"); the native undo gate passed on the published source.
- The first Marketplace listing readback after upload still showed 0.3.15 as the newest version, so public indexing is pending. Marketplace installation was not tested.

## 0.3.17 prerelease-channel publication

- The owner authorized publishing 0.3.17 to the prerelease channel on December 12, 2026; the authorization covers 0.3.17 on the prerelease channel only.
- Published `hungtienhuang.t3-vscode` **0.3.17** to the Marketplace **prerelease** channel on **December 12, 2026** from clean source commit `979f634`, with `npx vsce publish --packagePath target-installer/t3-vscode-0.3.17.vsix --pre-release`; `vsce` reported `DONE  Published hungtienhuang.t3-vscode v0.3.17.`
- VSIX SHA-256: `1dac685b65e481b75da5e73608eaa9ce020e0a748c247182e536308ba6ce467a` (45 files, 4.02 MB, `preview: true`, `PreRelease=true`). Annotated tag `v0.3.17` on `979f634` and a GitHub prerelease with the VSIX and its checksum.
- Bundled client packages come from fork release `v0.1.15-rev.0` (`vendor/VERSION.json`).
- Fresh-context regression reviews (GPT-6.2 Sol) over five rounds; every finding was fixed except two declined as pre-existing in 0.3.16 and harmless under React 19 (the file picker's `.finally` updates and refocuses a composer that already unmounted). A blind two-model investigation (GPT Astra, Claude Opus) designed the fix for the too-large-file local path landing in the wrong draft after it survived two fix rounds.
- Checks on the release source: typecheck, 944/944 unit tests, `pnpm run build`, `verify-ui.mjs` 6/6, `verify-views.ts` 16/16, and `verify-multi-environment.ts` 17/17 against isolated 0.1.15-rev.0 servers including live GPT-6 Luna (low) turns. The native undo gate passed 18/18 in real VS Code on the published source; its "editor reference / hidden tab" step in a session tab timed out on two earlier attempts while the machine's load average was 51–70, and passed at 37.
- Known pre-existing flakes, also failing on the 0.3.16 source here: the `verify-views.ts` streaming step (1–2 in 30 isolated runs) and a real-Git timing test in `worktreeEnvironment.test.ts` under heavy load.
- Marketplace installation was not tested; public indexing may lag.

## 0.3.18 prerelease preparation

- The owner authorized Marketplace prerelease 0.3.18 on December 15, 2026. The client packages are pinned to T3 Code fork v0.1.16-rev.2 at `d6ffe5a814`.
- Fresh-context regression review approved `bcc6ab4` for packaging (9.5/10) after all four findings were fixed. The reviewer confirmed that the full UI suite passed, including image-paste undo and redo.
- Candidate checks passed, including typecheck, 948 unit tests, the production build, `verify-ui.mjs` (6 checks), and `verify-views.ts` (16 checks).

## 0.3.18 prerelease-channel publication

- The owner explicitly authorized **0.3.18** on the Marketplace prerelease channel on **December 15, 2026**, shipped alongside T3 Code fork release v0.1.16-rev.2; the authorization covers 0.3.18 on the prerelease channel only.
- Published from source commit `11ee408` (tag `v0.3.18`, GitHub prerelease with the VSIX and checksum); `vendor/VERSION.json` records T3 Code `v0.1.16-rev.2` at `d6ffe5a814`.
- A fresh-context regression reviewer compared `a814183..bcc6ab4`: round 1 not approved (expired weekly limits distorted pooled usage, no "Waiting to refresh" state, a verify-ui streaming fixture race also present on the baseline); round 2 approved for packaging (9.5/10) with all findings fixed.
- Passed 948 unit tests, typecheck, build, `verify-views.ts` (16/16) and the full isolated `verify-ui.mjs` run including image-paste undo/redo; `verify-edh.mjs --undo-only` passed in isolated VS Code without a waiver.
- VSIX `target-installer/t3-vscode-0.3.18.vsix`: 51 entries, version 0.3.18, publisher `hungtienhuang`, `preview: true`, `Microsoft.VisualStudio.Code.PreRelease=true`; SHA-256 `6ba861beedf7f0da0c2154767a19a0065582a2676432d1d8f0ec3633ac912b42`. `vsce publish --pre-release` reported success.
- Right after upload, `vsce show` still listed 0.3.17 as the newest prerelease; the 0.3.18 listing and validation were pending, so Marketplace installation is not yet claimed verified.

## 0.3.19 prerelease-channel publication

- The owner explicitly authorized **0.3.19** on the Marketplace prerelease channel on **December 15, 2026**, shipped alongside T3 Code fork release v0.1.16-rev.3; the authorization covers 0.3.19 on the prerelease channel only.
- Published from source commit `27e5840` (tag `v0.3.19`, GitHub prerelease with the VSIX and checksum); `vendor/VERSION.json` records T3 Code `v0.1.16-rev.3` at `b5444fe320`.
- A fresh-context regression reviewer compared `11ee408..3372d60`: round 1 not approved (undo gate not yet run on the candidate, an older peer health check could restore an unlinked machine, disabled machines with failing agent links showed red, the user guide described the removed dialog); round 2 on `3372d60..fedc90d` approved for packaging (9/10), and its two documentation nits and test suggestion were applied in `27e5840`.
- Passed typecheck and 948 unit tests; `verify-edh.mjs --undo-only` passed 18/18 in isolated VS Code (Xvfb, seeded isolated T3 home, `CHROMIUM_PATH` set) without a waiver. A first run under heavy machine load timed out closing a side-chat tab after 8 passing checks; the rerun passed in full.
- VSIX `target-installer/t3-vscode-0.3.19.vsix`: 55 entries, version 0.3.19, publisher `hungtienhuang`, `preview: true`; SHA-256 `69f1d6238a0387e7c42077352429ecaebc083648ef39ac5fde75f457eae3c95a`. `vsce publish --pre-release` reported success.
- Right after upload, `vsce show` still listed 0.3.18 as the newest version; the 0.3.19 listing was pending, so Marketplace installation is not yet claimed verified.

## 0.3.20 prerelease-channel publication

- The owner authorized 0.3.20 for the prerelease channel only. The Marketplace accepted the upload on December 18, 2026. The first public listing check still showed 0.3.19.
- Annotated tag `v0.3.20` points to `00ef53d`. The bundled packages match T3 Code v0.1.16-rev.6 at `10a6c66fbd`.
- Gemini 4 Neon and Muse Wonder Full approved the final changes. All 955 unit tests and 14 two-server checks passed, along with the build, type checks, webview, composer, view and preview tests. Isolated VS Code verified native undo without a waiver, sidebar moves, reordering, draft and scroll restoration and expanded lists.
- The prerelease installer has 55 entries. The GitHub download matched the uploaded file byte for byte. SHA-256 `d8d4b186957ca3053f1b8c54578df43bc7243e8858e5d4793eb3547b75a32658`.

## 0.3.21 prerelease-channel publication

- The owner authorized 0.3.21 for the prerelease channel only. `vsce publish --pre-release` reported success on December 19, 2026 at 17:07 ET. The first public listing check still showed 0.3.20.
- Annotated tag `v0.3.21` points to `69c7592`, the packaged source. The bundled packages match T3 Code v0.1.17-rev.0 at `8138401701`.
- Codex Astra reviewed the release candidate (4/10, then 8/10 after fixes); every finding, including non-blocking ones, was fixed with a test that failed before the fix. A fresh-context Opus re-check of the final source left nothing open.
- Passed typecheck, 980 unit tests, `verify-ui.mjs` three runs in a row, `verify-views.ts` 18/18, the 0.1.17 real-VS-Code checks (`--t3-017-only`) and a typed No project chat moved between two isolated 0.1.17-rev.0 servers. The native undo gate passed 19/19 without a waiver at 16:03 ET against an isolated server reporting 0.1.17-rev.0.
- The prerelease installer has 58 entries, version 0.3.21, publisher `hungtienhuang`, `preview: true`. The GitHub download matched the uploaded file. SHA-256 `0de457e8da9c67cb3c06182592e036d97c7824c2b14b722b5becd0289643a319`.

## 0.3.22 prerelease-channel publication

- The owner authorized 0.3.22 for the prerelease channel only. `vsce publish --pre-release` reported success on December 25, 2026 at 00:46 ET.
- Annotated tag `v0.3.22` points to `8ffe6c2`, the packaged source. The bundled packages match T3 Code v0.1.17-rev.5 at `8608a91348`.
- A fresh-context reviewer (Claude Opus 5.6) found one blocking fault (a click on a question card's picture sent the answer) and several small ones; all were fixed with tests, and the final source was signed off. Known and left: the task editor shows a task's script as it was when the editor opened.
- Passed typecheck, 1,002 unit tests, `verify-ui.mjs` 9/9 and the multi-environment checks 14/14. The native undo gate passed 19/19 without a waiver at 00:39 ET against the released T3 Code 0.1.17-rev.5. Starting T3 Code from VS Code was tried on Linux only.
- The prerelease installer has 58 entries, version 0.3.22, publisher `hungtienhuang`, `preview: true`. SHA-256 `2bd1b5598f0ca9e6e76d1740cb7eabaa4d54221d715cb555003b2ff5b0c3e33a`.

## 0.3.23 prerelease-channel publication

- The owner authorized 0.3.23 for the prerelease channel only. `vsce publish --pre-release` reported success on December 26, 2026 at 07:38 ET. Two uploads before it ended with `read ECONNRESET` and had not arrived. The third went over IPv4: `NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection"`.
- Annotated tag `v0.3.23` points to `e10766e`, the packaged source. The bundled packages match T3 Code v0.1.18-rev.0 at `f025ed9966`.
- Codex Astra reviewed the candidate in several rounds. The storage of half-finished answers was blocked three times and then cut back to a small design on the advice of two independent models; the clean-up of missing worktrees was left out. The final source was signed off. Known and left: a click elsewhere in VS Code within one second after an editor reference can be undone once.
- Passed typecheck, 1,062 unit tests, the browser checks, `verify-views.ts`, the machines picker and the workspace check in real VS Code, and live runs against v0.1.18-rev.0, v0.1.17-rev.7 and the official 0.1.17 and 0.1.18. The native undo gate passed 21/21 three times in a row without a waiver. It had failed on the commit before for a real fault, a lost cursor, which was fixed. Not tried: Windows, two physical machines, copying a project from a real server.
- The prerelease installer has 58 entries, version 0.3.23, publisher `hungtienhuang`, `preview: true`. SHA-256 `744c06bcf1cf8c7fef8a68ca7ae587d8154fbfcd2807796e01323a2c5ab2c415`.

## 0.3.24 prerelease-channel publication

- The owner authorized 0.3.24 for the prerelease channel only. `vsce publish --pre-release` reported success on December 26, 2026 at 14:40 ET, at the first try over IPv4 (the `NODE_OPTIONS` of 0.3.23).
- Annotated tag `v0.3.24` points to `1fe7f7a`, the packaged source. The bundled packages match T3 Code v0.1.18-rev.0 at `f025ed9966`, unchanged since 0.3.23.
- Codex Astra reviewed the candidate. Picture labels on the clipboard were blocked three times and then became plain text on the advice of two independent models. The final source was signed off. Known and left: search does not highlight a later caption when two earlier captions of the same picture look the same once shown.
- Passed typecheck, 1,099 unit tests, the browser checks (16), `verify-views.ts` (18), the machines picker and the workspace check in real VS Code. The native undo gate passed 26/26 three times in a row without a waiver, against v0.1.18-rev.0. Not tried on the final source: older and official servers, Windows, two physical machines.
- The prerelease installer has 58 files, version 0.3.24, publisher `hungtienhuang`, `preview: true`. SHA-256 `8a33e6650d7758fe3ae72a2dafb748e5f39a254077dfd93531977e0850acdc1c`.

## 0.3.25 prerelease-channel publication

- The owner authorized 0.3.25 for the prerelease channel only. `vsce publish --pre-release` reported success on December 27, 2026 at 09:46 ET, at the first try over IPv4 (the `NODE_OPTIONS` of 0.3.23).
- Annotated tag `v0.3.25` points to `2c4a557`, the packaged source. The bundled packages match T3 Code v0.1.18-rev.2 at `c4a96e47ce`.
- Codex Astra reviewed the candidate in several rounds. Stop, Escape twice and what comes in while a message is being sent were blocked again and again until each got one rule in one place, on the advice of two independent models. The final source and the release commits were signed off. Known and left: work that starts in the instant a Stop is on its way is stopped too, because `thread.stop` cannot name a run.
- Passed typecheck, 1,126 unit tests, the browser checks, `verify-views.ts` and worktrees, and live answers and requests against v0.1.18-rev.2. The native undo gate was accepted for the packaged commit without a waiver. Not tried on the final source: older and official servers, Windows, two physical machines.
- The prerelease installer has 58 files, version 0.3.25, publisher `hungtienhuang`, `preview: true`. SHA-256 `78571e7c46f07f663924b7f11f9efef80db52a66e06c16d7ea1d43d266b9468e`.

## 0.3.35 release-channel publication

- Released on GitHub, as a normal release, on December 31, 2026 at 18:05 ET under the owner's standing rule for finished changes. The owner then chose the Marketplace's release channel for this version; `vsce publish` without `--pre-release` reported success at 18:07 ET with the same file, over IPv4 (the `NODE_OPTIONS` of 0.3.23).
- Annotated tag `v0.3.35`; the installer was packaged from `f809d42`, and the tagged commit differs only in this file. The bundled packages are those of 0.3.34.
- Three reviews by GPT-6.3 Astra (high): 5, 8 and 9.5 of 10, approved at `7864d6d`. After that only the version, texts and one check changed.
- Passed typecheck, 1,280 unit tests, the seven browser parts, `verify-composer-undo.ts`, `verify-views.ts` and the native undo gate for the packaged source without a waiver. `verify-views.ts` failed between 17:00 and 18:00, when "This evening" comes before "In 1 hour" in the snooze menu; it now takes the hour by its name.
- Not tried: Windows, macOS, a quote from LaTeX Workshop's own viewer. A click in mt3 on a quote of an attached PDF that was made here does not open the PDF there, as before.
- The installer has 316 files (three new ones find the page in a PDF), version 0.3.35, publisher `hungtienhuang`, `preview: false`, no prerelease property. SHA-256 `e6f0a6cb98c2dbff7a73a8d5325b4bb97bd3ee387ace97f4b0ef70a372db4da0`.

## 0.3.34 release-channel publication

- Released on GitHub, as a normal release, on December 30, 2026 at 18:47 ET under the owner's standing rule for finished changes. The owner then chose the Marketplace's release channel for this version; `vsce publish` without `--pre-release` reported success at 18:49 ET with the same file, over IPv4 (the `NODE_OPTIONS` of 0.3.23).
- Annotated tag `v0.3.34`; the installer was packaged from `74569f7`, and the tagged commit differs only in this file. The bundled packages are those of 0.3.33.
- Reviews by GPT-6.3 Astra: not approved at `859c2cb` (no way back to Automatic when only the chosen account reports), `8945c70` (an account without an address could mean the one of another machine) and `502a9c9` (a usage hub's accounts moved to the other machine), approved at `dff841f` and for the final `74569f7`.
- Passed typecheck, 1,272 unit tests, the seven browser parts, `verify-composer-undo.ts` and `verify-views.ts`, and the native undo gate for the packaged source without a waiver. One browser part first failed on a busy computer (a key took 232 ms) and passed alone.
- Not tried: Windows, macOS, the list with real accounts on two machines.
- The installer has 313 files, version 0.3.34, publisher `hungtienhuang`, `preview: false`, no prerelease property. SHA-256 `fb9c851b17de9572bb32f76dac8cdaf62e73d912ace45f9029fbe85d23e32ef9`.

## 0.3.33 release-channel publication

- Released on GitHub on December 30, 2026 at 16:36 ET under the owner's standing rule for finished changes. The owner then chose the Marketplace's release channel for this version; `vsce publish` without `--pre-release` reported success at 16:38 ET with the same file, over IPv4 (the `NODE_OPTIONS` of 0.3.23).
- Annotated tag `v0.3.33`; the installer was packaged from `c9f0c75`, and the tagged commit differs only in this file. The bundled packages are those of 0.3.32.
- Reviews by GPT-6.3 Astra: not approved at `d6cd3a6` (an undo could swap two pictures, and undo, redo, undo could send one twice) and at `88b07d3` (two windows on one question could swap two files), approved for packaging at `f55e20d`. Since then only the changelog and this file changed.
- Passed typecheck, 1,270 unit tests, the seven browser parts, `verify-composer-undo.ts` and `verify-views.ts`, and the native undo gate for the packaged source without a waiver. The gate has two new parts, for an answer and for a note.
- Not tried: Windows, macOS, the same question in two real VS Code windows.
- The installer has 313 files, version 0.3.33, publisher `hungtienhuang`, `preview: false`, no prerelease property. SHA-256 `2195167d8c2da89b85447d92209e19b32b8ef8697bd3bd57ac198670a6de5f63`.

## 0.3.32 release-channel publication

- The owner chose on December 30, 2026 to publish 0.3.32 on the Marketplace's release channel, for everybody; that covers this version only. It is the first one there since 0.3.15. Released on GitHub, as a normal release, on December 30, 2026 at 12:31 ET, under the owner's standing rule for finished changes. `vsce publish` without `--pre-release` reported success at 12:33 ET with the same file, over IPv4 (the `NODE_OPTIONS` of 0.3.23). A helper's permission check had refused the upload before; it was done from the thread in which the owner gave the yes.
- Annotated tag `v0.3.32`; the installer was packaged from `f29bd6b`, and the tagged commit differs only in this file. The bundled packages are those of 0.3.31.
- Reviews by GPT-6.3 Astra: three rounds, 9 of 10 each, the last on `f29bd6b` with approval for the release channel. It read the code for the upgrade from 0.3.15 as well.
- **The upgrade from 0.3.15 was tried in real VS Code** with an isolated profile and server: a draft typed into a new chat of 0.3.15, then 0.3.32 installed into the same profile and started. It started without an error in its log, stayed signed in, listed the sessions, and the draft was in the message box. Earlier runs said nothing about the draft: the script had not typed it into the message box of 0.3.15, or stopped at a fault of its own before it installed 0.3.32.
- Passed typecheck, 1,268 unit tests, `verify-composer-undo.ts`, `verify-views.ts` and the native undo gate with 61 parts for the packaged source, without a waiver. The gate passed in full at the last run; two earlier ones each lacked one part, a different one each time (the secondary side bar; a reply to another message in a session tab). Browser parts 1, 2, 6 and 7 passed at once; parts 3, 4 and 5 failed on a busy computer (4 and 5 at time limits, 3 with two files of an answer in another order) and passed when repeated alone.
- Not tried: Windows, macOS, VS Code 1.100 with official T3 Code 0.1.5, and an installation from the Marketplace.
- The installer has 313 files, version 0.3.32, publisher `hungtienhuang`, `preview: false`, no prerelease property. SHA-256 `57eff792ea97243683d73515a102a08cfb64b6d03570cd9189dd1f1502e481a6`.

## 0.3.31 prerelease-channel publication

- Released on GitHub, as a normal release, on December 30, 2026 at 10:25 ET, under the owner's standing rule for finished changes. The owner then authorized 0.3.31 for the Marketplace's prerelease channel, and `vsce publish --pre-release` reported success at 10:41 ET with the same file, over IPv4 (the `NODE_OPTIONS` of 0.3.23).
- Annotated tag `v0.3.31`; the installer was packaged from `c31633b`, and the tagged commit differs only in this file. The bundled packages are those of 0.3.30.
- Reviews by GPT-6.3 Astra: 6, 8, 8 and then 10 of 10, with approval for packaging at `c31633b`. Found and fixed: **Check now** could report an answer that did not come, in three ways; an ignored outage outlived the machine's return while VS Code was closed; the last-seen time ignored other windows; a lost sign-in was blamed on the other machine.
- Passed typecheck, `verify-machines-picker.mjs` in real VS Code (its source changed after that only in `checkRemotes`, which has unit tests), `verify-composer-undo.ts`, `verify-views.ts` and the native undo gate with 61 parts for the packaged source, without a waiver. On a busy computer browser parts 3, 5 and 6 ran into time limits and passed when repeated alone. Two unit tests of `worktrees.test.ts` wait half a second for a setup and failed under that load, in 0.3.30 as well; they passed when repeated. Not tried: Windows, macOS, and the item with real machines that go away.
- The installer has 313 files, version 0.3.31, publisher `hungtienhuang`, `preview: true`. SHA-256 `40f3d99c3fc365f37740ad66d9b12e708f2e34a16518921956da62a1ffd3144a`.

## 0.3.30 prerelease-channel publication

- Released on GitHub, as a normal release, on December 30, 2026 at 04:47 ET, under the owner's standing rule for finished changes. The owner then authorized 0.3.30 for the Marketplace's prerelease channel, and `vsce publish --pre-release` reported success at 08:55 ET with the same file, over IPv4 (the `NODE_OPTIONS` of 0.3.23).
- Annotated tag `v0.3.30`; the installer was packaged from `c5372e9`, and the tagged commit differs only in this file. The bundled packages match mt3 v0.1.18-rev.11 at `27766532a8`.
- Reviews by GPT-6.3 Astra: 5, 7, 7 and then 9 of 10, with approval for packaging at `c5372e9`. Found and fixed: search counted answers that have no row, a question without its questions blanked the chat, keys reached what lies behind an opened card, a queued answer that was changed elsewhere showed the old answer, and an address pasted over words inside a link made a link in a link.
- Passed typecheck, 1,251 unit tests, `verify-composer-undo.ts`, `verify-views.ts` and the native undo gate for the packaged source, without a waiver. Four of the seven browser parts passed at once; parts 4, 6 and 7 each ran into a 30-second limit on a busy computer and passed when repeated, the check of answered questions six times more. The live answers against a real v0.1.18-rev.11 server passed before the last two fixes. Not tried: Windows, macOS, a remote server, and older servers other than by imitation.
- The installer has 313 files, version 0.3.30, publisher `hungtienhuang`, `preview: true`. SHA-256 `e80fabcab9bb36069012c6d06b19cb78a9d5e340a52793e281a9040f20b52139`.

## 0.3.29 prerelease-channel publication

- Released on GitHub, as a normal release, on December 29, 2026 at 06:06 ET, under the owner's standing rule for finished changes. The owner then authorized 0.3.29 for the Marketplace's prerelease channel, and `vsce publish --pre-release` reported success at 11:01 ET with the same file, over IPv4 (the `NODE_OPTIONS` of 0.3.23).
- Annotated tag `v0.3.29` points to `172f10d`; the installer was packaged from `fe39619`, which differs only in `docs/feature-history.md`. The bundled packages match mt3 v0.1.18-rev.6 at `d377d85019`.
- One reviewer (GPT-6.3 Astra) scored it 7 and then 9 of 10 and approved it for packaging at `fe39619`. It had found that update pages were not followed after an explicit reconnect, that a page still called a machine with the setting off, and that the menu copied a whole figure for words picked inside it.
- Passed typecheck, 1,238 unit tests, the seven browser parts, `verify-composer-undo.ts` and `verify-views.ts`. The native undo gate passed all 57 parts for the packaged source without a waiver. Two checks each failed once on a busy computer and passed when repeated: the cursor after Ctrl+Home right after focus, which 0.3.28 does too (2 of 12 runs), and the wait for a new message box after a reconnect in `verify-composer-undo.ts` (then 10 of 10). Not tried: Windows and macOS.
- The installer has 313 files, version 0.3.29, publisher `hungtienhuang`, `preview: true`. SHA-256 `ac035beab1c58352ae10e3d1d4b4123d6c22fee98561c0da499fa0e5d0bf4de0`.

## 0.3.28 prerelease-channel publication

- The owner authorized 0.3.28 for the prerelease channel only, together with mt3 v0.1.18-rev.5. `vsce publish --pre-release` reported success on December 28, 2026 at 23:27 ET over IPv4 (the `NODE_OPTIONS` of 0.3.23).
- Annotated tag `v0.3.28` points to `2c69808`, the packaged source. The bundled packages match mt3 v0.1.18-rev.5 at `747cdf5121`.
- One reviewer (GPT-6.3 Astra) scored it 9 and then 10 of 10 and approved it for packaging at `cdeeafe`. The last commit only moved `vendor/VERSION.json` to the final commit of v0.1.18-rev.5.
- Passed typecheck, 1,224 unit tests, the seven browser parts, `verify-composer-undo.ts` and `verify-views.ts`. The native undo gate passed for the packaged commit without a waiver. Not tried: Windows and macOS.
- The prerelease installer has 312 files, version 0.3.28, publisher `hungtienhuang`, `preview: true`. SHA-256 `2b3617adcb9f76cb274611a4c0aca1c44a987ac737ce17c6e24b80639c1b9902`.

## 0.3.27 prerelease-channel publication

- The owner authorized 0.3.27 for the prerelease channel only, to be published together with T3 Code v0.1.18-rev.4 once all checks pass. `vsce publish --pre-release` reported success on December 28, 2026 at 12:15 ET over IPv4 (the `NODE_OPTIONS` of 0.3.23).
- Annotated tag `v0.3.27` points to `dea2896`, the packaged source. The bundled packages match T3 Code v0.1.18-rev.4 at `769e0e8672`.
- One reviewer read the candidate in three rounds, 5 to 7 to 9 of 10: joining two unsent texts could let one label stand for two pictures or files, and a key inside a comment, a file name or an address reached the person's other computers. The final source was signed off; the last commit only moved `vendor/VERSION.json` to the final commit of v0.1.18-rev.4.
- Passed typecheck, 1,221 unit tests, the seven browser parts, `verify-composer-undo.ts` and `verify-views.ts`. The native undo gate passed for the packaged commit without a waiver. Two checks each failed once in many runs for a reason not found: the cursor outside the large question's answer after an editor reference, and the keyboard focus after VS Code's menu on a table. Not tried: Windows, macOS, input methods, a screen reader, older servers, two physical machines.
- The prerelease installer has 312 files, version 0.3.27, publisher `hungtienhuang`, `preview: true`. SHA-256 `07457999904220f025063eedcc300dd943396c26eaf5a6093d48d618e491d26a`.

## 0.3.26 prerelease-channel publication

- The owner authorized 0.3.26 for the prerelease channel only. `vsce publish --pre-release` reported success on December 27, 2026 at 23:56 ET, at the first try over IPv4 (the `NODE_OPTIONS` of 0.3.23).
- Annotated tag `v0.3.26` points to `6aa3b41`, the packaged source. The bundled packages match T3 Code v0.1.18-rev.3 at `d653f25c5e`.
- Two reviewers (GPT-6.3 Astra, high) read the candidate in halves. The message box, undo, pictures and queue went from 5 to 8 to 9 of 10: what belongs to the text beside it (a draft's time, a file's snapshot, a quote's comment, the replied message) did not follow undo, and a reopened draft lost the unsaved code of a last reference when typing went on. Messages, the `@` menu, the question window and settings went from 7 to 9. The final source and the changelog were signed off; the last commit only moved `vendor/VERSION.json` to the final commit of v0.1.18-rev.3.
- Passed typecheck, 1,173 unit tests, the seven browser parts, `verify-composer-undo.ts` and `verify-views.ts`. The native undo gate passed all 44 parts for the packaged commit without a waiver. An earlier run had 42: on a very busy computer VS Code did not pass one Ctrl+X on. Not tried: older and official servers, Windows, macOS, input methods, a question window in two VS Code windows, two physical machines.
- The prerelease installer has 306 files (244 are the color rules of single languages), version 0.3.26, publisher `hungtienhuang`, `preview: true`. SHA-256 `d193a106b82efc1e24d15eecce7d4e71da52168fe750d8a6ebb2f0a11411d988`.

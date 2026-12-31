# T3 VSCode feature history

This document tracks features by release, including how later versions changed them. Versions refer to T3 VSCode, not the separate T3 Code server. Historical entries were checked against Git and the v0.0.1–v0.0.7 release documentation; v0.0.9, v0.1.10 and v0.1.11 were local previews, and v0.1.12 is the first Marketplace alpha prerelease; v0.1.13 is published on the release channel, with same-version revisions including double-click renaming, session search, tab History, new-chat actions, Markdown composer tools, durable draft recovery, occurrence search filters, dense transcript spacing with visible assistant messages and connection onboarding that opens Sessions automatically. The Windows pairing fix was published as prerelease v0.1.14 and promoted to release v0.1.15 after the owner confirmed the preview works.

The published v0.1.16 includes selected-text image descriptions, local model management, compact session activity, scheduled tasks and queued-message editing. The v0.1.17 prerelease adds agent-only response diffs. Its published Git baseline is `b71e129` (manifest v0.1.16). The owner explicitly authorized publication of v0.1.17 to the Marketplace prerelease channel. v0.1.18 is published to the Marketplace release channel from `251cfec`, with the transcript resize-padding, streaming row-overlap and automatic usage-refresh changes. v0.1.19 was published to the Marketplace prerelease channel with the owner's explicit authorization, and keeps that background usage refresh from delaying sent messages. v0.1.20 reworks how file references and assistant quotes are written into and rendered from a message. It was authorized for and published to the prerelease channel, though the upload returned an outage page and was recorded as failed until a later readback showed the Marketplace had ingested it; its changes ship again in v0.1.21. The owner explicitly authorized v0.1.21 for the Marketplace prerelease channel. v0.2.0 is authorized for Marketplace prerelease publication, with its version unchanged from the reviewed candidate. v0.1.23 was published to the Marketplace stable channel on 2026-10-18; the immediate listing readback still showed v0.1.22, so public indexing is pending. v0.2.1 is a version-only republish of v0.2.0's worktree work (no runtime changes), authorized for and published to the Marketplace prerelease channel; its listing readback also lagged the upload. See the release verification entries below for earlier installers and publication history. v0.2.2 is the prerelease that follows v0.2.1 with chat copy fixes, the context window meter, subagent-aware working status, pending-request card improvements, merge-back tracking, and revert/restore. v0.3.0 adds remote environments: sessions from other machines paired by link appear beside local ones. v0.3.4 is a prerelease, built locally and not published. It adds starting and cloning conversations on paired machines, the T3-style thread menu with snooze and unread state, and rail and usage refinements.

## Overview

| Feature name | Description | Introduced in | Last changed in |
| --- | --- | --- | --- |
| [Sessions sidebar](#sessions-sidebar) | Session manager with tags, pinned ordering, optional grouping by project with waiting sessions on top and named sections, a Snoozed shelf, live subagent counts, update pages and reorderable chats in the Secondary Side Bar. | v0.0.7 | v0.3.29 |
| [Scheduled task management](#scheduled-task-management) | Machine-grouped project/session task lists, once and webhook schedules, and independent editor tabs. | v0.1.16 | v0.3.23 |
| [Workspace scope](#workspace-scope) | Project-wide sessions and tasks across main and linked checkout windows. | v0.0.2 | v0.3.0 |
| [Independent chat views](#independent-chat-views) | Move chats between the editor and sidebar. Drafts recover text, references and attachments. | v0.0.2 | v0.3.21 |
| [Conversation management](#conversation-management) | Rename or regenerate titles, pin, snooze, duplicate, copy details, mark unread, set auto-settle, archive, restore, move and delete conversations. | v0.0.1 | v0.3.23 |
| [Pull requests on conversations](#pull-requests-on-conversations) | Linked change requests, checks, review guides and sign-in. | v0.3.7 | v0.3.7 |
| [Guest sharing](#guest-sharing) | Guest links and owner review of guest messages. | v0.3.7 | v0.3.7 |
| [Settled and Archive](#settled-and-archive) | Separate collapsible lists for settled and archived conversations. | v0.0.6 | v0.3.7 |
| [Conversation search](#conversation-search) | Searches native thread titles and message snippets. | v0.0.1 | v0.1.22 |
| [Find in session](#find-in-session) | Progressive message-text and full-history occurrence search, persistent filters and collapsible Above/Side results. | v0.1.13 | v0.3.30 |
| [Conversation status and notifications](#conversation-status-and-notifications) | Immediate accepted-send status, pinned Working header, input notifications, number-key answers, and answered questions as one button that opens the card as it was answered, and question cards with files, notes per option and a large view that can be a VS Code window of its own. | v0.0.1 | v0.3.33 |
| [Link requests](#link-requests) | Review or decline requests to link environments. | v0.3.7 | v0.3.7 |
| [Message navigation rail](#message-navigation-rail) | Previews (with send time) and jumps between exchanges in the current conversation, centred in the whole conversation; earlier pages load at the top. | v0.0.8 | v0.3.24 |
| [Side chats](#side-chats) | Side questions in editor tabs beside the main conversation, with composer references and nested Sessions rows. | v0.3.15 | v0.3.24 |
| [Subagent conversations](#subagent-conversations) | Nested local and remote child conversations in Sessions and Worktrees with a route back to the parent. | v0.0.1 | v0.3.25 |
| [Untouched chat cleanup](#untouched-chat-cleanup) | Removes untouched root/worktree chats while retaining drafts and setup attempts for retry. | v0.0.8 | v0.2.0 |
| [Compact composer](#compact-composer) | Permanent toolbar and checkout choice beside permissions inside the message box; undo/redo in every chat tab; T3 Code's own editor with labels, links and formatted Markdown inside the text, list numbers a right-click sets, label words edited in place, and tables. | v0.0.1 | v0.3.34 |
| [Context window meter](#context-window-meter) | Ring + percent after the model and mode showing live provider usage against the model's context window. | v0.2.2 | v0.3.24 |
| [Slash commands and file suggestions](#slash-commands-and-file-suggestions) | Offers provider commands, skills and files with explicit source checkout paths; with fork features, filters by kind and machine that the arrow keys change. | v0.0.6 | v0.3.27 |
| [Queue and steer](#queue-and-steer) | The send key queues follow-ups; the opposite Ctrl/Cmd shortcut steers supported active runs, or sends and opens the next session when idle; Alt+Enter sends and closes the tab; a message can wait as a draft or go out at a set time; an edited one is kept back, and several go out together; what is typed and not sent follows to the person's other computers, and two such texts can be joined. | v0.0.6 | v0.3.27 |
| [Send shortcut](#send-shortcut) | Chooses whether Enter or Ctrl/Cmd+Enter sends, as T3 Code's send shortcut setting does. | v0.3.17 | v0.3.17 |
| [Queue controls and task progress](#queue-controls-and-task-progress) | Edits, reorders and sends queued follow-ups, with a Ctrl+Enter Send now shortcut; shows current tasks. | v0.0.6 | v0.3.22 |
| [Attachment presentation](#attachment-presentation) | Draft and sent previews with local recovery after closure; numbered labels with a description and a menu; cut, delete and × take pictures along, and undo brings them back. | v0.0.1 | v0.3.27 |
| [Clipboard paste and file picker](#clipboard-paste-and-file-picker) | Image paste uses selected words as its description; local uploads survive tab closure; in Full access a too-large picked file becomes its local path. | v0.0.8 | v0.3.24 |
| [Streaming and progressive history](#streaming-and-progressive-history) | Streams replies as appended text, loads older history and trimmed details on demand, and keeps rows separate as rich content settles. | v0.0.1 | Unreleased |
| [Markdown and media](#markdown-and-media) | Formatted text with even edges, code in the theme's colors, underline, tables with a copy menu, images, video and audio. | v0.0.1 | v0.3.32 |
| [Collapsed activity](#collapsed-activity) | Timed thought/tool groups; settled rounds fold behind one toggle, keeping steer replies and answers visible. | v0.0.1 | v0.1.13 |
| [MCP Apps](#mcp-apps) | Interactive MCP tool apps in the transcript. | v0.3.7 | v0.3.7 |
| [Interactive HTML graphics](#interactive-html-graphics) | Displays T3's inline HTML visualizations and mockups, larger under the resting mouse. | v0.0.8 | Unreleased |
| [Mermaid diagrams](#mermaid-diagrams) | Renders diagrams with native theme colors, an expanded preview and a switch to the source. | v0.0.8 | v0.3.26 |
| [Figures](#figures) | Draws the numbers an agent writes as a figure, also maps, spreads and panels, with a table, the source and a large view. | v0.3.29 | v0.3.30 |
| [Update pages](#update-pages) | Pages an agent keeps about a topic of a session, as editor tabs and as rows below the session. | v0.3.29 | v0.3.29 |
| [Two-column reading](#two-column-reading) | Optional message columns over one scroll position (fork features); an earlier version was removed in v0.1.10. | v0.0.9 | v0.3.23 |
| [Workspaces](#workspaces) | T3 Code's workspaces as VS Code windows (fork features). | v0.3.23 | Unreleased |
| [Math rendering and copying](#math-rendering-and-copying) | Renders KaTeX with scrolling, floating previews and copy actions, and LaTeX algorithms as a paper prints them. | v0.0.8 | v0.3.27 |
| [Models and provider instances](#models-and-provider-instances) | Server catalogs with per-instance visibility and drag ordering, optionally shared on supported fork servers. | v0.0.1 | v0.3.22 |
| [Model search and favorites](#model-search-and-favorites) | Searches visible models and saves favorites locally or on supported fork servers. | v0.0.4 | v0.3.22 |
| [Effort and permission controls](#effort-and-permission-controls) | Reasoning, Speed and Ultracode in the model picker; all four runtime modes in the composer. | v0.0.1 | v0.3.21 |
| [Account usage](#account-usage) | Collapsed sidebar limits per provider, pooling or splitting hub accounts, refresh time and Status meters action. | v0.0.6 | v0.3.25 |
| [Status bar meters](#status-bar-meters) | Shows pooled quota bars with one segment per account and the next reset on hover, where a list picks a provider or one account. | v0.0.7 | v0.3.34 |
| [Shared refresh settings](#shared-refresh-settings) | Minute-based default and usage/worktree overrides, including fractional intervals. | v0.2.0 | v0.2.0 |
| [Native file links](#native-file-links) | Opens chat-linked files and ranges in VS Code and reveals VSIX packages in the system file manager. | v0.0.1 | v0.3.20 |
| [Editor references](#editor-references) | Inserts file ranges, words of a PDF, also of an attached one (as their LaTeX line when the source is there, else with the page), and with fork features whole files and folders, with checkout-aware labels and preserved source URIs. | v0.0.4 | Unreleased |
| [Assistant citations](#assistant-citations) | Inserts user and assistant message quotes at the prompt cursor with comments and source links. | v0.0.4 | v0.3.28 |
| [Response forks](#response-forks) | One timestamped response footer per run, with a supported fork at its settled end. | v0.0.5 | v0.3.21 |
| [Saved turn diffs](#saved-turn-diffs) | Shows agent-only response files, counts, the current checkpoint checkout branch and files merged in from a subagent checkout. | v0.0.6 | v0.3.0 |
| [Revert and restore](#revert-and-restore) | "Edit from here" rewinds the conversation only; "Restore files to this point" is a separate, guarded extension-owned Git restore that keeps your edits where it can. | v0.2.2 | v0.3.0 |
| [Conversation tab titles](#conversation-tab-titles) | Editor and sidebar tabs follow conversation titles. | v0.0.2 | v0.3.20 |
| [Open Web UI](#open-web-ui) | Opens the current conversation in the system default browser. | v0.0.7 | v0.1.10 |
| [Broadcast mode](#broadcast-mode) | Beta: masks detected emails, IP addresses, API keys and amounts on screen while sharing it. | v0.3.21 | v0.3.21 |
| [Local connection and pairing](#local-connection-and-pairing) | Discovers and pairs with a local server, starts an installed T3 Code, supports Windows CLI launchers and reports the failed connection stage. | v0.0.1 | v0.3.22 |
| [Remote environments](#remote-environments) | A native Machines picker shows health and manages pairing, agent access, remote projects and machine names; with the fork from 0.1.17-rev.4, T3 Code's own Machines page does. An item in the status bar names the machine that needs the user. | v0.3.0 | v0.3.31 |
| [Managed policy](#managed-policy) | Shows the managing organization and applies server policy restrictions. | v0.3.7 | v0.3.7 |
| [Missing-server setup](#missing-server-setup) | Guides first connection, distinguishes failures and opens Sessions directly; background service is optional. | v0.0.1 | v0.1.13 |
| [Settings organization](#settings-organization) | Groups native settings into Appearance, Reading, Composer, Usage, Refresh and Connection, including fork opt-in. | v0.0.9 | v0.3.26 |
| [Native themes and fonts](#native-themes-and-fonts) | Theme foregrounds and equal chat/search typography. | v0.0.1 | v0.1.13 |
| [T3 VSCode branding](#t3-vscode-branding) | Extension identity, scannable README listing and a separate user guide for reference detail. | v0.0.7 | v0.3.28 |
| [Isolated development and packaging](#isolated-development-and-packaging) | Tests in disposable profiles and builds VSIX installers with dependency notices on Windows and Linux. | v0.0.1 | v0.3.21 |
| [Release versioning](#release-versioning) | Keeps the owner-selected version, publishes only a specifically authorized version/channel, and tags each published version with a GitHub release. | v0.1.10 | v0.3.7 |
| [Feature tracking and regression review](#feature-tracking-and-regression-review) | Maintains this history and requires an independent review before packaging. | v0.0.8 | v0.0.8 |
| [Tab History](#tab-history) | Searchable conversation switching within each editor tab. | v0.1.13 | v0.1.22 |
| [New chat editor actions](#new-chat-editor-actions) | Fresh chat tabs from the Command Palette, header and sidebar. | v0.1.13 | v0.2.0 |
| [Markdown composer tools](#markdown-composer-tools) | Literal formatting, selection wrapping, automatic numbering, indentation and undo. | v0.1.13 | v0.1.21 |
| [Message timestamps](#message-timestamps) | Recorded local date/time beside prompts and run footers; extension-wide Date Format and Time Format settings. | v0.1.22 | v0.3.16 |
| [Dense transcript spacing](#dense-transcript-spacing) | Compact gaps, one author per run and unobtrusive message actions. | v0.1.13 | v0.1.22 |
| [Worktree management](#worktree-management) | Machine-grouped checkouts, creation, import, parallel runs, review, selected-file apply and session branch policies; optionally as a tree. | v0.2.0 | v0.3.23 |
| [Worktree environments and settings](#worktree-environments-and-settings) | Service-backed native settings, extension-owned Python environments per checkout and a default session branch policy. | v0.2.0 | v0.3.7 |

## Sessions and navigation

### Tab History

#### v0.1.13

- Add a default-closed, searchable History picker to each editor tab with workspace sessions, status badges and nested subagents.
- Switch only the originating tab while retaining its conversation drafts and keeping Settled and Archive separate.
- Support keyboard navigation, Escape and outside-click dismissal in narrow editor groups.

#### v0.1.22

- Classify each ordinary conversation once by its own state; keep all matching subagents beneath it without duplicate parent context rows.

### New chat editor actions

#### v0.2.0

- A new chat inherits the selected checkout without inheriting the source conversation’s binding guard. Opening another worktree window retains all project sessions and tasks.

#### v0.1.13

- Make **Open New Chat in Editor Tab**, the chat-header plus and the sidebar New button create separate conversations and tabs.
- Create Command Palette chats in the active editor group and header-triggered chats in their originating group.
- Preserve existing tabs, drafts, attachment ownership and current-conversation links while removing untouched new chats when closed.

### Sessions sidebar

#### v0.3.29 — update pages

- An opened session has the group **Updates** first when an agent keeps pages for it. See [Update pages](#update-pages).

#### v0.3.25 — T3 Code's list, and yellow for what waits (fork features)

- The band of a project has its full width again, as the app's; v0.3.24 had it start after the arrow. A guide line in the theme's color
  marks what is inside a session.
- Collapse all closes projects and sessions in one write, also the projects inside Snoozed, Settled and Archive, but never those
  shelves or the groups inside a session. The list keeps its
  height until the pointer leaves the row, so no other row slides under it.
- Owner's decision: yellow is for what waits for the user, blue for work and the open chat. `--status-asks` is for text and
  `--status-asks-fill` for marks; approvals have it too. VS Code's own tab icons cannot follow, as they are files.
- Validation: `keptOpen.test.ts`, `statusColors.test.ts`, `verify-fork-sessions.mjs`.

#### v0.3.24 — a session opens only when the user opens it

- Owner's decision: showing a chat, a restart, a move in the list or a new section never opens a session. Only its arrow does.
- `keptOpen.ts` keeps what was turned, by session and not by its place in the list, in the view's own state. VS Code keeps
  that for each window over a quit, also for one without a folder (tried in real VS Code). Entries of sessions that are gone
  leave after 60 days, and at most 300 stay.
- Search and tag filter show hits on top of that and never write it. A `<details>` reports `toggle` also when a search opened
  it, so the groups listen to the click instead. Open sessions in a closed shelf are not followed on the server.
- Look, chosen with the app's: the lists' tabs are editor tabs on a gray derived from the side bar's color, and a project's
  band starts after its arrow. The app's Workspaces band has no counterpart here; Workspaces is a tab.
- Validation: `keptOpen.test.ts`, `sessionTree.test.ts`, `verify-fork-sessions.mjs` (restart, two windows, up to the waiting
  ones and back, search, filter).

#### v0.3.23 — projects, tabs per window and low rows (fork features)

- The snapshot's `fork` field exists only while the setting is on and is the one gate of the new lists. It says whether the
  window shows no, one or several projects (checkouts of one repository count as one) and how projects group over machines,
  by T3 Code's rule: a copy without a repository joins the only one of its name, and nothing is guessed.
- The first tab is named **Projects** while sessions are grouped, else **Sessions**; its id, commands and saved state do not
  change. Workspaces is hidden in a window with one project, unless a workspace opened it; Worktrees with no folder open.
- Session rows have two lines (title and details, with the tags in the second), project and tree rows 22 px.
- Validation: `projectGroups.test.ts`, `workspaces.test.ts`, and `verify-fork-sessions.mjs` in `verify-ui.mjs`.

#### v0.3.23 — waiting sessions and named sections (fork features)

- While `t3-vscode.forkFeatures.enabled` is on, open sessions that wait for the user stand on top, without a heading:
  first those that stand still, then those whose agent works on beside its question, longest wait first. The rules are
  T3 Code's own. A row says who asks when that is a subagent or a section member. Search shows no such group.
- Threads tagged `section:<key>/<name>` stand under the session tagged `section:<key>`: the oldest open owner on their
  own machine, else the oldest one. Without an open owner, or with the owner filtered out, they stay in the list.
- The host sends `section` and `request` per thread only while the setting is on and takes the section labels out of
  `tags`, so every list, filter and menu follows without its own check and the setting acts at once. This needs no
  fork server.
- Send-and-next (`nextActiveSession`) uses the same order, with awake section members after their owner.
- **Remove from section** is in the thread menu and in the native **Thread Actions** picker, for members only.
- The History picker and the Worktrees tab keep their layout.
- Validation: `sessionTree.test.ts`, `forkSessionList.test.ts`, and `verify-fork-sessions.mjs` in `verify-ui.mjs`.

#### v0.3.21 — shorter repository labels

- Show repository names without their owners unless different owners share the same name. Keep custom project titles.

#### v0.3.21 — Faster updates across tabs

Sessions shares its list and workspace lookups across views while a reply streams. Bursts of session updates now trigger one check of the selected conversations and worktrees.

#### v0.3.20 — sidebar tabs

- Snoozed, Settled and Archive keep separate headings when several lists are open. Each expanded list scrolls independently.
- Gemini and Muse approved packaging. All 955 unit tests and the webview checks passed. Isolated VS Code checks covered native undo and redo, reordering, moving both ways, independent drafts, reading position and a layout fixture with 4, 54 and 395 entries.

- Open or return to a conversation in **T3 Chat**. Use **+** for another tab, including a second draft on a paired machine. Drag tabs or use Shift with the arrow keys to reorder them.
- Close a tab with its close button, middle-click or Delete. Only the active sidebar tab renders a transcript.

#### v0.3.20 — secondary sidebar chat

- Set `t3-vscode.chatLocation` to `secondarySideBar` to reuse T3 Chat for sessions, new chats and editor references. Editor tabs remain the default.
- After a remote conversation, New Chat reopens the machine picker in the sidebar. If a remote draft is already open, New Chat opens a separate tab to preserve the draft.
- Selecting a local session uses its own machine and checkouts for file references and autocomplete, even when the next new chat defaults to a remote machine.
- Independent review cleared the sidebar and restoration fixes. All 953 unit tests and 14 two-server checks passed. Isolated VS Code runs verified cold restoration and one-step undo and redo in new chats, session tabs and the secondary sidebar.

#### v0.3.19 — running subagent count

- Show a bot and the running subagent count beside the provider icon. Hide the count at zero. Use the shell's count or the pending background roster on older servers.

#### v0.3.14 — stopped runs and snooze wording

- A conversation whose latest run was stopped or cancelled no longer shows the Done badge
  (T3 Code 0.1.10, `40dcbc5f6a`).
- Snooze wake times count clock minutes (`04572419e4`): a fresh one-hour snooze reads "wakes in 1h"
  instead of "60m".

#### v0.3.7

- Show conversation tags, filter sessions by tag and reorder pinned conversations by dragging or using arrow keys on the grip.
- Filter from a tag icon left of the sort button: its menu selects several tags at once (a session shows when it has any checked tag), clears the filter and holds the per-environment "Hide tagged threads" toggles; the button shows an active state while filtering. Tags are stored on the T3 server; T3's web app has no tag display and only honors the hide setting.
- Snoozed, Settled and Archive headers stay visible: each open shelf scrolls in its own body instead of the shelf area scrolling as a whole.
- Validation (sidebar follow-up): 712/712 unit tests; `scripts/verify-ui.mjs` passes end to end, including tag-menu checks and Settled/Archive headers staying visible with 45 settled rows scrolled. Running the fixture also caught an open Settled shelf collapsing to zero height, fixed in `ca7de96`.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

#### v0.1.23 — same-version rebuild

Keep minute/hour/day ages through exactly 14 days. Beyond 14 days, show the full last-activity date and time on the existing second line using the selected Date Format and Time Format. The same instant remains available in the tooltip.

#### v0.1.23 — same-version rebuild

Single-clicking an entry opens a native VS Code preview tab. Another preview replaces it; double-click keeps it open. Existing tabs are reused, and editing keeps the preview open. Sidebar selection follows the opened session.

#### v0.0.7

- Make Sessions the default sidebar page and retain a separate Chat mode for smaller screens.
- Start Account & Usage collapsed so conversations get the sidebar space.

#### v0.0.8

- Preserve the active editor chat and draft while its History page is open.
- Show sessions directly below search and remove the redundant project heading and project-level New Thread button.

#### v0.0.9

- Make the sidebar a session manager and remove its Chat/Sessions switch and embedded chat.
- Remove redundant History, New, Open in Editor and Usage title actions while keeping the browser shortcut and one New control above search.

#### v0.1.13

- Route the sidebar New button through the dedicated new-editor action without replacing the sidebar selection.

#### v0.1.13 — onboarding revision

- Show Sessions immediately after connection, with provider setup guidance above the list when no models are available, while retaining access to existing conversations.

#### v0.1.16 — session activity

- Show last-active time beside the provider on the existing metadata line, including nested, settled and archived sessions. Branch names and snippets yield space before the time.
- Use message/run timestamps, excluding visits and metadata changes; empty sessions use creation and unknown historical activity stays blank. Refresh every minute and on visibility changes.
- Show minutes, hours and days through 7 days, then a local date (with year when needed); expose exact local time to hover and assistive technology. Boundary and timestamp-source tests cover metadata changes, unknown/future dates and older years.

#### v0.1.21

- Reclaim 56px above the first conversation: drop the section-label band that repeated the selected tab, move its `+` beside the search field, and take the padding off the Account & Usage header and the tab bar. The `+` acts on the open tab, and only that tab's button is in the accessibility tree.
- Give each row two lines — a title that wraps to two and owns the full width, then run status, branch or match, age and icons — with the expand chevron spanning both so it never shortens the title. Titles read about 40px wider.
- Separate rows with a hairline instead of whitespace, at padding relative to the interface font size, and run the selection as a full-width band. Rows drop from about 50px to 35px. The separator is derived from the foreground because `--border` matches the sidebar background in several light themes, and joins the other explicit boundaries under high contrast, where the selection also gains an outline because the platform paints its background the same colour as the list.

#### v0.1.22

- Add a sort button beside the existing New button; its floating menu orders sessions by last activity or title in either direction without shifting the list.
- Remember the order in the view across reloads while retaining pinned precedence, shelf membership and subagent ancestry; sessions without activity use their recorded update time.
- Match the Settled, Archive and settings rows to the Sessions/Tasks tab strip height, including interface font scaling.
- Match the Sessions search row’s height and top/side spacing to Tasks, and reserve the clear control’s space so typing and clearing do not resize the field or move its buttons.

#### v0.3.0

- Show sessions from paired remote machines in the same lists when their repository matches an open folder. Rows carry a machine badge with the machine name; local rows are unchanged.
- Keep a disconnected machine's sessions listed while it reconnects. See [Remote environments](#remote-environments).

#### v0.3.1

- Remove the "‹machine› disconnected — reconnecting" line above Sessions; the Environments section shows that state. See [Remote environments](#remote-environments).

#### v0.3.4

- **Unread.** A coloured dot beside the title and a status word mark what needs the person: indigo **Input** (unchanged label), red **Failed** and green **Done** when the latest run failed or finished after the last visit, amber **Woke** when a snoozed thread came back. All titles keep the theme's colour and weight. An earlier build faded rows with nothing new to the muted colour, as T3 Code does, but on real themes that grey was hard to read against the sidebar, so it was removed after owner feedback. The rules are T3's own: a never-opened thread is not unread unless its run failed.
- Read state lives on the T3 server (`lastVisitedAt`), so it is shared with T3 Code in both directions. The extension sends `thread.visit` (watermark: the thread's `updatedAt`) only while the thread's editor tab is visible and the VS Code window has focus, at most once per 10 s unless something unseen is showing. A run that finishes in a background tab or an unfocused window stays unread. This is stricter than T3 Code, which counts any open thread as seen (owner decision). **Mark unread** holds until the thread changes or leaves the screen.
- **Snoozed** shelf above Settled lists snoozed threads, soonest wake first, each with "wakes in 45m / 3h / 2d". It appears only when something is snoozed. A thread returns to the list when its time passes (the host re-checks at the next wake time) or early when it needs someone, following T3's raised-hand rules. Worktrees still lists snoozed sessions under their checkout.
- Validation: unit tests for the unread rules, custom snooze parsing, the Snoozed shelf, visit throttling/holds and host capability gating, commands, visibility/focus and duplicate opening (590/590 at that point; 603/603 with the later remote-machine work). The views fixture checks the dots, Done label, unchanged title colour on read rows, keyboard submenus, the submenu in a 360 px sidebar, snooze to the shelf and Wake. `scripts/verify-thread-attention-live.ts` against an isolated T3 0.1.1 server (temporary base directory and port) with one GPT-6 Luna (low) turn: 6/6 — capabilities advertised, a visible tab records the visit, Mark unread restores Done and holds while on screen, leaving and returning reads it again, snooze/wake and the auto-settle opt-out round-trip, and Duplicate creates a "(copy)" thread carrying the conversation.
- Regression review (covers every v0.3.4 entry: usage plan line, section-header inset, rail centring, automatic earlier pages, thread menu, unread and snooze): a fresh-context Opus review against `68a1105` first blocked on one bug — after Mark unread, leaving and returning to the tab did not mark the thread read again, because the server leaves `updatedAt` unchanged and the visit was treated as already sent. Fixed by clearing the sent watermark on hold, with the unit and host assertions corrected. Its non-blocking findings were also fixed: a checkout whose only session is snoozed no longer says it has no sessions, choosing from a side submenu returns focus to the row, the rail is first in reading and Tab order again (portal slot prepended to the conversation), the native Snooze picker follows Time Format, and Mark-unread holds survive a reconnect. Re-review: APPROVE WITH NITS (Duplicate has no capability gate because T3 has no fork flag; the rail slot is a non-React node in a React parent). Final checks: typecheck, 590/590 unit tests, `pnpm build`, `verify-views.ts` 16/16, `verify-ui.mjs` up to its known subagent-archive stop with the new rail checks passing, and the 6/6 live check above. `verify-views.ts`'s resize check is flaky on unmodified `68a1105` too (2 of 4 runs).
- Unpublished installer `target-installer/t3-vscode-0.3.3-thread-menu-unread.vsix` (SHA-256 `0948da4f60119c5bf923f28005f07600f92528a08e8c5afaa62c20220c60d148`), built from the uncommitted working tree on `68a1105`; manifest unchanged at 0.3.3, not installed or published.


#### v0.3.8 — pinned section titles

- The **Account & Usage**, **Machines** and **Sessions** titles never scroll away, however long their lists are or however short the sidebar is. Each section's title stays fixed while only its open content scrolls, and the sections above shrink down to their titles before the Sessions tabs are pushed off screen.
- The Machines list height is adjustable: drag the separator under it, or focus it and use Up/Down (20 px steps), Home and End. Double-click returns to the automatic height. The chosen height is kept with the sidebar's view state, like the session sort.
- The sidebar itself never scrolls; Sessions keep a few rows (up to 96 px) and the setup notice shrinks too, so neither pushes the tabs away.
- Validation: browser fixture with 40 machines and both sections open at 820, 420 and 260 px high checks that all three titles stay on screen, including after the document and sidebar are scrolled. A plain click on the separator keeps the automatic height. It also checks keyboard and drag resizing and the double-click reset. Screenshot: `sections-pinned.png`.

#### v0.3.10 — title-bar actions and solid colors

- **Reconnect** and **Settings** moved from the sidebar's bottom bar to its title bar beside **Open Web UI** (commands `t3-vscode.reconnect` and `t3-vscode.settings`); the sidebar has no footer. Editor-tab session drawers never had this footer (they show the compact history list).
- Colors are more solid: status icons and labels (Done, Failed, Woke, branch, machine) draw at full strength instead of 70–85% opacity, chips use VS Code's opaque badge colors, and restore badges are filled.

### Scheduled task management

#### v0.3.23

- Save new and changed tasks again. 0.3.22 sent `gateScript: undefined`, which the connection's encoder
  refuses, so every save failed. The field is now left out, and the fake transport encodes task saves
  and commands as the real connection does, so the unit tests catch an undefined field.
- Validation: `verify-scheduled-live.ts` against isolated T3 Code 0.1.17, 0.1.18 and fork 0.1.17-rev.7.

#### v0.3.22 — tasks paused by settling their session (fork 0.1.17-rev.4)

- T3 Code 0.1.17-rev.4 pauses a session's repeating tasks while it is settled. The task list and editor say so
  instead of showing the task as merely disabled, and settling here names the paused tasks once, with **Keep running**.
- Local tasks only, as the rest of the task list. Validation: `src/host/threadActions.test.ts`.

#### v0.3.22 — gate scripts stay the server's (fork 0.1.17-rev.5)

- From 0.1.17-rev.5 agents can set the script that decides whether a timed run starts. The editor shows it under
  **Runs a script first**, read only, with the full text on hover, and says that it moves along when the result session
  or the workspace changes. T3 Code's own form edits it. A save no longer sends it, so it cannot put an older one back.
- Validation: `src/webview/taskGateScript.test.ts`, `src/host/scheduledTasks.test.ts`.

#### v0.3.16 — clear result-session binding

- Choosing **Post results to: new session** on an existing task explicitly clears its saved result session, preserving the task’s origin.

#### v0.3.10

- Replace the Project dropdown with machine shelves using saved fold state and machine-targeted new-task actions; show project headings only for multi-root machines.
- Remote scheduled tasks are explicitly unavailable in this view; no remote task action can reach the local store. Repeated project names in other pickers show the machine name.
- Validation: typecheck clean; 737/737 unit tests; build and deterministic UI verification pass. `verify-views.ts` passes all steps before the known “Steer with queued message” timeout; later steps were not reached.

#### v0.3.7

- Style once and webhook controls and policy notices with VS Code theme colors; managed policy can restrict webhook tasks.
- Add once and webhook schedules, filter editing, endpoint and token controls, delivery history, and policy notices. Unsupported schedule fields remain read-only.
- T3 reference: `packages/contracts/src/scheduledTask.ts` and `packages/client-runtime/src/scheduledTaskWebhook.ts`.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

#### v0.1.23 — same-version rebuild

Task entries open independent editor tabs with the same preview/keep behavior. Editing keeps the tab open; drafts survive sidebar navigation and webview reload. Save or Cancel closes the task editor, while Task manager returns to the sidebar. Restored task tabs wait for task data before validation.

#### v0.1.16 — local source revision

- Add Sessions/Tasks sidebar tabs, independent Subagents/Scheduled tasks groups in expanded sessions and a current-session-only Scheduled drawer in chat. Each manager owns its New button; project tasks require no parent thread.
- Open a shared secondary sidebar editor from every task entry point. Preserve the main chat's model, selection and draft; return to the prior front page after Save, retain edits on Back and discard on Cancel.
- Edit task prompt, model, advertised effort, interval/fixed schedule, result destination and enabled state. Default new tasks only to advertised GPT-6 Luna Low; otherwise require an explicit model. Saving does not run the task.
- Keep task origin separate from its mutable result destination using extension-owned server/project/task associations. Older tasks without trustworthy origin remain in the project list; support explicit origin IDs from newer servers.
- Validate project/workspace scope and fresh configuration, reject deleted/stale tasks, preserve modes/attribution/provider options and newer server fields, and use partial enable updates. Display unsupported newer schedules without overwriting them.
- Pass deterministic host tests and real create/edit/list/subscription/model/low-effort persistence checks against an isolated T3 home. Combined UI/review validation is recorded under Release verification before packaging.

#### v0.1.16 — task navigation recovery

- Keep the sidebar mounted during a same-environment reconnect so unsaved task forms, Back-retained drafts, list queries, scroll and expansion state survive connection recovery.
- Route the existing Sessions command to the Sessions front page and Account & Usage to the visible front page, keeping any task draft for reopening.
- Cover reconnect and both native navigation events in the deterministic multi-view task fixture. Independent regression review identified these cases before packaging.

#### v0.1.16 — scheduled effort validation

- Offer only effort choices that can be stored as model settings for scheduled tasks; prompt-driven choices such as Claude Ultrathink remain available through the task prompt.
- Reject newly introduced prompt-driven option values at the host boundary and remove them when switching task models, while retaining preexisting saved options and prompt text on unrelated edits.
- Cover the Claude descriptor case with a dedicated host regression and task-editor browser assertion after independent review identified the mismatch.

#### v0.1.16 — compact task manager heading

- Remove the repeated project-name row above Tasks when the workspace exposes one project, so the heading, count and New task action begin the list directly.
- Retain the project selector when multiple projects are available, without changing task scope, session ownership or independent creation.
- Verify the single-project layout in the existing scheduled-task browser fixture; record final review and local installer verification below before packaging.

#### v0.1.21

- Match the conversation rows: two lines, hairline separators and the same relative padding, dropping a task row from up to 122px to about 34px.
- Drop the origin column from the project list, where it read "Independent task" for almost every row, and fold it into the schedule tooltip.

#### v0.1.22

- Use the same icon-only Scheduled tasks button as adjacent chat-header actions; preserve its accessible name, drawer toggle and session task count in the tooltip.

#### v0.3.10

- Project pickers (Tasks, New worktree chat) name the machine when a project's name is not unique or the project is on a paired machine, e.g. "t3-vscode · GPU box", and are as tall as the other sidebar inputs.

### Workspace scope

#### v0.2.0

- Recognize Git common-directory identity so a linked-worktree window shows the entire project’s conversations, worktrees and scheduled tasks. New chats may choose the open checkout; existing conversations retain their own checkout.

#### v0.0.2

- Match projects to opened folders using canonical paths, including their worktree and archived conversations.
- Allow an empty VS Code window to browse projects and start a supported projectless conversation.

#### v0.0.7

- Scope session badges and input notifications to the current workspace.

#### v0.0.8

- Resolve inline media relative to the source conversation's worktree, matching native file links.

#### v0.3.0

- Match a remote project to the window by Git repository identity (upstream or origin remote) instead of workspace path, since remote paths differ from local ones. Local matching by canonical path is unchanged.

### Workspaces

#### Unreleased — no tab for a single project

- The **Workspaces** tab is hidden whenever the window shows one project. Until now a workspace with one project that had opened the window kept it.
- The ways that remain there: **Open Workspace…** in the Command Palette, which got **New workspace…**, and **Edit** when the open one is chosen. Deleting needs a window with several projects or none, or T3 Code.
- Validation: `projectGroups.test.ts`; `verify-workspaces.mjs` in real VS Code.

#### Unreleased — the filter means what it says

- **Only those complete on this computer** no longer lets the open workspace through when a project of it is missing.
- Validation: `verify-fork-sessions.mjs`.

#### v0.3.23 (fork features)

- T3 Code's `workspace.*` entries, read from the local server and the user's other connected machines and written to both.
- Each opened workspace has a folder in the extension's global storage, named by its id, with a `.code-workspace` file named
  by its first name. Only the folder list is written, in place, so comments and settings stay; `t3-folders.json` beside it
  says which folders came from T3 Code. The file never moves, because VS Code keeps a window's state by its path, and
  folders keep their order, because VS Code restarts extensions when the first one changes.
- Copying a missing project uses the local server's tracked clone.
- Validation: `workspaceFile.test.ts`, `workspaceCopies.test.ts`, `workspaces.test.ts`, and `scripts/verify-workspaces.mjs` in real, hidden VS Code, which also
  checks that VS Code's own menu opens only where it does something.

### Independent chat views

#### v0.3.21 — Keep chats open during recovery

After a local disconnect, chat tabs and Sessions stay visible with a small Reconnecting… status. You can keep editing your draft and send it once the connection returns.

- Review fix: approval, question, secret, delegated-approval and link-request actions wait the same way. Their buttons are disabled with "Answer when it reconnects" while answers stay editable, and they return with the connection (`scripts/verify-ui.mjs`).

#### v0.3.20

- Move a chat between the editor and Secondary Side Bar from its tab or conversation header. The chat keeps its draft, attachments, cursor, unsent question answers and reading position. The default location stays the same.

- Restored chat tabs open their saved conversation. A tab without a saved conversation stays blank even when a session is selected in the sidebar. During startup, a saved tab waits for its conversation to appear, including on a paired machine. It leaves the new-chat draft alone.

#### Unreleased — `verify-views.ts` queue section is unstable (resolved)

- Root cause: a test race, not a product defect. Before "Unsupported steering safely queues" the
  check waited for the "Send now" control to vanish and for the running placeholder, but both were
  already true before the unsteerable-turn push (the turn was running and the queue empty), so the
  waits passed at once. Ctrl+Enter could then land while the composer still offered steering, and it
  correctly sent a steer. Instrumentation confirmed it: the placeholder never changed after the push.
  The check now waits for the shortcut hint to drop "to steer" and for the fixture's queued messages
  to reappear. Three consecutive full runs passed, where it had failed up to half the time.

- The queue section of `scripts/verify-views.ts` fails intermittently on the "Unsupported steering
  safely queues" step, where the dispatch resolves to `start_immediately` against an expected
  `queue_after_active`. The rate moves with machine load, from clean to roughly half of runs.
- It is **not** caused by the performance work: reverting the decoder and markdown changes leaves
  the same rate, and the commit before them shows it too.
- Two real defects in the check were fixed along the way and are worth keeping: it read the *last*
  `message.dispatch` after only waiting for the composer to clear, so under load it asserted against
  the previous submission's mode; and it proceeded as soon as the Send-now control vanished, which
  is a different signal from the composer seeing a running turn. Neither fully stabilises it.
- Unit tests and `scripts/verify-ui.mjs` are stable and green throughout. This check needs a
  deliberate look at how the fixture drives queue state; it should not be read as passing.
- A later review suspected the host's unsequenced snapshot apply (`handleThread` applies any
  `snapshot` item without comparing its sequence) as a production ordering hazard. Upstream T3 does
  the same (`client-runtime/src/state/threads.ts`, the `item.kind === "snapshot"` branch resets the
  sequence): the server sends a snapshot only when a subscription starts. So the host keeps upstream's
  behaviour; the instability belongs to how the fake transport orders queue state.

#### Unreleased — build each push once, and not at all for the sidebar

- The session list travels as a patch, like the transcript: summaries a webview already holds go as
  ids only. Each summary is compared once per push with the last equal one for its id, so every
  view's encoder then compares identities. While a reply streams, the transcript patch also omits the
  row order when it is unchanged. It names the order it assumes by a per-webview id (not the
  state's revision, which a request reply and a push can share) plus the row count. A webview that
  reloaded or missed a push reports itself incomplete and is sent a whole state. The first patch
  after a whole state always carries its keys. The encoder compares rows by
  position when the order is unchanged. On the 300-conversation, 4,000-item benchmark (three
  views): bytes per push 885 KB → 22 KB; webview decoding ~20ms → ~2ms; whole push ~43ms → ~22ms.
  Validation: 2 new tests in `src/shared/transcriptWire.test.ts`.

- The transcript is also mapped once per push for each conversation shown, not once per view: the
  mapping depends on the thread and never on the view. With two tabs on one 4,000-item conversation
  plus the sidebar, snapshot building fell from 26–28ms to 13ms per push. Like the thread list, the
  result lives for one push only. Caching across pushes would not help while streaming, because every
  token replaces the projection.

- The thread list is derived once per push instead of once per open view. Nothing in it depends on
  which view is being built, but the per-view derivation cache is reset for every snapshot, so a
  three-view push derived and allocated the whole list three times. It is cached only inside a push:
  attention state depends on the clock, so a later push must re-derive for a snooze to expire.
- The Sessions sidebar no longer builds or receives a transcript. Nothing under `SidebarView` reads
  one, yet it auto-selects the newest conversation, so every push mapped every row and sent the
  largest field in the payload for a surface that never renders it. Its `activeThreadId` still
  stands, which is what the usage meter and the selected-row highlight use, and it no longer opens a
  prompt-suggestion stream either, since it renders no composer.
- This is configured by the extension (`rendersTranscript`) rather than hard-coded to the sidebar's
  id, because a host driven directly — tests, scripts — legitimately uses that id as a general view
  and still expects a complete snapshot.
- Measured on 300 conversations with one 4,000-item conversation and three open views, timing a real
  push rather than a direct snapshot call: **median 26.64 ms → 16.62 ms, p90 45.71 ms → 19.45 ms**,
  and the sidebar's payload 2,136 KB → 231 KB. The coalescing budget is 32 ms, which the baseline
  p90 exceeded.
- Validation: a host test pins the production configuration — a sessions-only view yields an empty
  transcript while keeping its selection, a chat view still gets one, and the suggestion stream
  follows the composer.


#### v0.1.23 — same-version rebuild

Session resources retain the current History selection for restoration. Opening the previous session from the sidebar creates/reuses the correct editor, while conversation drafts remain independent.

#### v0.0.2

- Give each sidebar/editor view its own selection and draft over one shared connection.
- Keep subscriptions alive until their last view closes and preserve selections across reconnects.

#### v0.0.5

- Keep response forks and thread actions in their originating view.

#### v0.0.7

- Copy the current sidebar conversation, unsent text and references when opening an editor tab.

#### v0.0.8

- Include uploaded attachments in draft handoff and wait for pending uploads before copying them.

#### v0.0.9

- Reuse the existing editor tab when selecting an already open conversation.
- Keep the last focused editor as the reference and account-meter target when the session manager gains focus.

#### v0.1.13

- Persist text, cursor position, references and attachment bytes in extension-owned local storage across tab closure and restart; web UI drafts remain separate.
- Preserve concurrent drafts with per-view records and file leases, retain uploads through closure, and clear only the accepted sending draft.
- Keep failed first sends and offline edits recoverable, with retryable restoration after reconnect.
- Keep tab-local History selection independent from sidebar links and notifications that reveal an existing editor.

#### v0.2.2 — editor-tab copy fix

- Fix Ctrl/Cmd+C copying nothing when the conversation is opened as an editor tab instead of the sidebar. No listener, keybinding or CSS in this extension explained the difference; VS Code's own editor-tab webview panels do not forward the native copy keystroke to the OS clipboard the way the sidebar view does. Added an explicit capture-phase handler in `AssistantSelectionMenu` that, on Ctrl/Cmd+C with a non-collapsed selection inside the transcript and no input/textarea/editable field focused, copies `selection.toString()` through the existing `copyText` bridge action and prevents the default. Runs on both surfaces; harmless where native copy already works.

### Conversation management

#### v0.3.23 — move a chat's folder or machine (Fork Features)

- With Fork Features on, a project chat that has started offers **Move to a new worktree…** or **Move back to the
  project folder**, and **Continue on another machine…**, which was for No project chats only. The setting plus the
  capabilities of the thread's own server decide, not its version (`src/shared/forkThreadActions.ts`), and the host
  refuses the calls as well. No project chats keep their move without the setting.
- Rules, questions and result messages follow T3 Code. A folder status that cannot be read counts as uncommitted edits.
  A machine that needs a project gets a second pick: its own choices, then the projects this window knows there.
- Differences from T3 Code: a chat with no message yet keeps the checkout choice instead of the folder move, and a
  machine without the repository is refused with its reason instead of offering to clone it there.
- Validation: `src/shared/forkThreadActions.test.ts`, `src/host/forkThreadActions.test.ts`.

#### v0.3.21 — Copy link in the thread menu (T3 0.1.17)

- **Copy link** moves out of the Copy submenu into the thread menu itself, as in T3 Code 0.1.17
  ("copy a thread link straight from the thread menu"). The submenu becomes **Copy other** (Path,
  Branch, Thread ID). The native **Thread Actions** picker gains the same **Copy link** entry.
- Validation: `scripts/verify-views.ts` checks the top-level item and the renamed submenu.

#### v0.3.15 — thread menu placement

- The header's thread menu opens with its right edge under its button. It used to reserve 160px beside itself for submenus and so opened far to the left; submenus already float and flip to whichever side fits.

#### Unreleased — copy a shareable thread link

- Add **Copy → Link**, matching T3 Code 0.1.7's shareable thread links. The Copy submenu previously
  offered only Path, Branch and Thread ID, none of which open the conversation anywhere.
- The link addresses the hosted app, which hands off to the desktop app, the mobile app or itself,
  so it works outside T3 Code. This is distinct from the existing one-time, expiring guest share.
- The host resolves it, scoping a conversation on a paired machine to that machine's environment;
  a local conversation's summary does not carry an environment id.
- Validation: `src/host/chatAssets.test.ts` covers the link's shape and the unavailable-thread error.

#### Unreleased — model switch history

- Show where the model or reasoning effort changed in a conversation, matching T3 Code 0.1.7. The
  server already recorded the switch on the user message that followed it; nothing rendered it.
- The row names the catalog display names, adds the effort on both sides only when the effort is
  what moved, and keeps a slug the server no longer advertises rather than hiding the change.
- Reads the wire's permissive selection shape: the legacy `provider` key and object-form options
  are normalized, so messages stored by older servers render instead of throwing.
- Validation: 11 unit tests in `src/shared/modelSwitch.test.ts`; `scripts/verify-ui.mjs` asserts the
  row's absence without a switch, both labels and the change kind with one, and the slug fallback.

#### Unreleased — snoozing an open question

- Snooze is now offered for a conversation with an open question, matching T3 Code 0.1.8 (upstream
  `e66c3168a4`, "allow snoozing pending input requests"): snoozing one means "ask me later", and
  only a question newer than the snooze wakes it early. A pending approval, a subagent request, a
  waiting guest message or a queued turn still blocks snoozing and still reads "waiting for you".
- Carried in with the 0.1.9 vendor resync rather than authored here; `src/host/threadAttention.test.ts`
  covers both the newly allowed question case and the still-blocked approval case.

#### v0.3.7

- Add and remove tags from thread actions; choose tags to hide and toggle hiding per environment.
- Use T3 snooze and wake rules for pending requests, guest attention and child approvals. Stop also addresses background work; **Force stop** appears for an unresponsive run when supported.
- Preserve tags and pull-request links in conversation summaries for the display controls added later in v0.3.7.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

#### v0.0.1

- Support rename, pin, archive, restore and deletion through the host's typed commands.
- Keep archived conversations discoverable and restorable.

#### v0.0.5

- Add mouse and keyboard context menus with native rename prompts and deletion confirmation.

#### v0.0.6

- Add settle/unsettle actions and compact native conversation controls.

#### v0.1.13

- Double-click the conversation title in the chat header to open the native Rename dialog; saved changes also update the session list and editor tab.

#### v0.3.3

- Add **Regenerate title** below Rename in the session and header actions menus and the native Thread actions quick pick. It asks T3 to generate a new title from the conversation, as it does after the first message (`thread.metadata.update` with `regenerateTitle`). While T3 works, the session row and chat header show a sparkle marker and the item becomes **Stop regenerating title**; the marker clears when the new title lands. The item appears only when the conversation's own server, local or remote, advertises the `threadTitleRegeneration` capability, so older servers keep just Rename; provider-run subagent conversations never offer it, as they also refuse sends.
- Validation: host test for capability gating, the dispatched command and the in-flight marker; an isolated T3 0.1.1 server (temporary base directory and port) advertised the capability. No live regeneration was run, since it calls the server's configured title model. Typecheck clean; 577/577 unit tests; `verify-views.ts` 16/16 PASS on 2 of 4 runs; the failing runs stop in the find-in-session or session-search steps, and committed `e93e17a` fails the same way on 1 of 3 runs, so this is a pre-existing flake. Fresh-context Sonnet regression review against `e93e17a`: APPROVE WITH NITS; applied all three (hide for provider subagents, add the quick-pick entry, show the marker in the chat header).

#### v0.3.4

- Reorder the session and header actions menu to follow T3 Code: Pin, Settle, Snooze › | Rename, Regenerate title, Duplicate thread, Mark unread, Auto-settle › | Copy › | Archive, Delete. T3's "New thread on main", "Filter by project" and "Project settings" are left out: the + button, the workspace-scoped list and T3's own settings cover them. (Owner decisions, recorded with the mockups.)
- Submenus always float beside their item, with room reserved when positioning the parent; narrow views constrain both menus to half the viewport and wrap labels so the submenu cannot cover parent actions. Hovering Snooze, Auto-settle or Copy never expands or moves the parent menu; Rename stays in place. Keyboard: ArrowRight/Enter opens and focuses the first item, ArrowLeft/Escape returns to the parent.
- Context-menu follow-up validation: typecheck, build, 603/603 unit tests, and the full isolated `verify-views.ts` fixture passed, including 240/280px Rename hit-testing and 360px side placement/layout stability. Fresh-context regression review caught and resolved overlap at 240px; final re-review approved with no blockers before VSIX packaging.
- **Copy ›** Path (the thread's worktree, else the project root), Branch (when the thread has one) and Thread ID.
- **Duplicate thread** forks the whole conversation from its latest settled point (`thread.fork`, `latest_stable`) as "<title> (copy)" and opens it in a new tab. Unavailable while a response is running and for provider-run subagents.
- **Snooze ›** offers T3's presets (In 1 hour, In 3 hours, This evening when more than an hour away, Tomorrow 9:00, Next week Monday 9:00) and **Custom…**, a native prompt that accepts a duration (90m, 2h, 3d), a time (14:00, today or tomorrow) or a date and time. A snoozed thread offers **Wake thread** instead. Not offered while the thread waits on the person.
- **Auto-settle ›** Enabled / Disabled sets T3's per-thread opt-out (`thread.auto-settle.set`); T3 Code shows the same setting.
- **Mark unread** appears only once the thread has a finished response: T3 rewinds the read watermark to just before the latest run's completion and rejects the command otherwise (found in the live check below).
- Each new item appears only when the thread's own server advertises the matching capability (`threadSnooze`, `threadVisitedTracking`, `threadAutoSettleOptOut`); the host rejects the command otherwise. The native Thread actions quick pick offers the same actions, with second steps for Snooze and Copy.

#### v0.3.5 — auto-settle follows each machine's settings

- **Auto-settle ›** (and the quick pick's auto-settle action) is now hidden when the thread's machine never auto-settles anything: `sidebarAutoSettleAfterDays` is null, `sidebarAutoSettleOnMerge` is off, and no project override turns either on. This mirrors T3's `autoSettlementConfigured` gate (`apps/server/src/orchestration-v2/ThreadSettlementService.ts`). It is machine-wide, not per project, because once T3's sweep runs it also settles threads whose pull request was closed whatever their own project's settings. The settings come from each server's own config stream, paired machines included, and changes apply live. Owner request: the per-thread "Enabled" check read as auto-settle being on while every machine had it off. T3 Code's own menu still shows the opt-out in that case; the server's behaviour is unchanged.
- Validation: typecheck and 605/605 unit tests, including override cases and a paired machine's config change reaching the redraw listener. Against an isolated T3 0.1.1 server with one GPT-6 Luna (low) turn, `verify-thread-attention-live.ts` passed 7/7; its new step turns auto-settle off and back on in that server's settings and checks the item hides and returns. The release regression review blocked a first per-project version, which hid the choice for threads T3 still settles on a closed pull request; fixed as above.

### Pull requests on conversations

#### Unreleased — open a link at what it references

- Opening a pull request keeps what its link pointed at, matching T3 Code 0.1.9's pull request deep
  links: a review comment, a diff line, the checks tab or the commit list.
- Fixes a real defect. The panel preferred the server's canonical address, which names only the
  request, so an agent's link to a specific comment landed on the request's root. The canonical
  address is still used for a plain link, and preferred when it already names the same target.
- The Open control now says what it will open, such as "Open comment" or "Open checks".
- Uses the vendored `pullRequestAnchor` parser, so GitHub and GitLab forms are both understood.
- Validation: 7 unit tests in `src/shared/pullRequestLinks.test.ts`, covering each target kind, the
  canonical-address preference, a missing canonical address, GitLab paths and a malformed URL.


#### v0.3.7

- Show linked pull or merge requests in Sessions and the conversation header. The header opens details, checks, change breakdowns and review guides, with refresh and browser links.
- Offer device sign-in where supported, show repository app access issues, and route requests through the conversation’s environment.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

### Guest sharing

#### v0.3.7

- Create a single-use guest link that expires after 24 hours, copy it, or stop sharing. Guests can see the conversation, including command output and reasoning.
- Review guest messages and attachments, then send or dismiss each message. Sharing follows T3 settings and managed Connect policy.
- T3 reference: `packages/contracts/src/guestShare.ts`.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

### Settled and Archive

#### v0.3.7

- Apply archive-located shell updates and refresh the archive after relevant changes, replacing the retired archive subscription.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

#### v0.0.6

- Provide separate collapsible Settled and Archive sections.

#### v0.0.7

- Keep both sections in the dedicated Sessions sidebar and load archived history separately.

#### v0.1.22

- Count and classify only ordinary conversations by their own state. Subagent state never adds a parent to another shelf, so a settled row’s menu genuinely offers **Un-settle thread**.

#### v0.1.23

- Fetch archive summaries in the background after connection without expanding the section or loading archived message histories. Show a spinner only during the request; archive errors keep chat usable and offer retry. Ignore results from obsolete connections.

### Conversation search

#### v0.0.1

- Filter the available conversation list by title.

#### v0.0.6

- Use T3's native conversation index so message text matches include snippets.
- Give search a visible bordered input and retain workspace scope.

#### v0.1.22

- Keep child-only matches under their ancestors in the ordinary parent’s own shelf, without duplicate contextual parent rows.

### Find in session

#### v0.3.30

- An answered question is found by its question and its answer, and not by the words meant for the agent. See [the button](#conversation-status-and-notifications).

#### v0.3.7

- Add **Message text only (progressive)**: compatible plain searches stream results from the conversation’s T3 environment and load history when a result is selected. Other searches retain the local full-history scanner.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

#### v0.1.13

- Open search with the header icon or Ctrl/Cmd+F and navigate every occurrence with Enter, F3 or arrow buttons.
- Show one row per occurrence at chat font size and line height, removing grouped-hit navigation and standalone truncation ellipses.
- Keep query, clear, case, whole-word, count, navigation, filters, placement and close controls in one compact row.
- Keep Filters open while adjusting message/activity sources, figures/code/equations/files, context lines, order or refresh; content selections combine with OR and intersect sources.
- Scan older history and lazy command details with progress, cancellation and explicit incomplete-result errors; no image OCR or embedded-page content search.
- Reveal and highlight matches without replacing the draft or another tab’s selection, including source snippets for Markdown and LaTeX.
- Update streamed matches and retain up to 20,000 navigable occurrences with bounded context previews and pagination.
- Collapse to a floating search bar plus results disclosure without reserved pane height; the disclosure restores the last placement.
- Use the layout icon to switch Above/Side or expand directly to Side from collapse, with automatic Above fallback below 640px.
- Preserve pointer/keyboard resizing and workspace-local layout, context, order and height, without sharing queries between tabs.

#### v0.1.20

- Search a quoted message as the transcript renders it: the readable quote block is excluded and each citation reads as its quote and comment, so results, previews and occurrence order match what is on screen instead of the stored wire text.
- Expand a quote automatically when a result inside it is opened, so the match is visible rather than hidden behind the collapsed card.
- Copy a message as it reads, with quotes in readable form instead of their citation URLs.

#### v0.1.22

- Highlight all rendered matches while search is open, including message prose and code, with a stronger current occurrence; maintain highlights as virtualized rows mount and streamed text changes.
- Clear highlights when the query is cleared or search closes, honor source/content/case/word filters, and retain the existing Above/Side search panel, source-only fallback and draft state.

### Conversation status and notifications

#### v0.3.33 — files stand in the order in which they were added

- Files added to an answer or a note stand, and are sent, in the order in which they were added. Before, the one that was read first came first, so a small text file could pass a picture.
- A file keeps the moment when it was added (`added` in `HeldFile`), and the extension and the views keep the list sorted by it (`withFile`). So nothing waits, and a file has the same place however long it takes to read: after undo and redo, in the other view of the same question, and when it was refused or the chat moved. A file of an older state has no such moment and stands in front.
- Trap: undo, redo and undo again can come before a picture's bytes are there. Only the newest way back adds it, and the extension never keeps a file twice.
- The message box had this fault only for pictures put in with **Cite**, which are drawn first. They now wait for each other. Pasted, dropped and picked files get their place before they are read.
- Validation: `heldAnswers.test.ts`, `verify-answer-files.mjs`, `verify-fork-question.mjs` and `verify-fork-add-to-chat.mjs`, which hold back the first file. All three browser checks failed before.

#### v0.3.30 — answered questions as one button

- As in mt3 0.1.18-rev.11: an answered question is one centered button with the question, and below it what was picked, written, noted and attached. A click opens the card as it was answered, only to read: all options with their notes, the own words, the files, and the text and pictures beside the question. Several questions have a tab each.
- Where an agent went on without the answer, the place of the question says **Asked here, answered later** with **Go to the answer**, and the opened answer has **Go to the question**. A question on a page of the history that is not loaded is fetched page by page, at most 20. While the answer waits in the queue there is no place to go to yet.
- The words that T3 Code adds for the agent (the quoted question, its options, the item id) stand nowhere any more: not in the chat, the queue, search, the message rail or a copy. The shared reader gives up on an answer whose question is not loaded when it holds a quote that can be the user's own or an earlier question without options. Then the last quote, which is the question for certain, is taken off, and all before it stays as it was sent.
- As in mt3 an answer in the queue has no **Edit** but **Open the answered question**: an edit changes only the text for the agent, not the question. Another client can still do that. The card, its button and the queue then show the message as it goes out; the question keeps what was given first, so `cardOfAnswer` compares the two. mt3 itself shows the first answer.
- Nothing behind the opened card hears a key: another question's digits, the queue's **Send now**, find, **Select All**, copy, the quote menu and the effort shortcuts ask `chatAway` or `isAway` first. The same holds under the large question.
- A question that comes without its questions, or without the one that was answered, is shown by what the answer tells.
- The rules are those of the app's `session-logic.ts`, in `src/shared/answeredQuestions.ts`; the texts are read by the shared `agentText.ts`. An answer given in the turn that asked is shown on the question and its own message is left out; an agent's answer keeps its message unless the question names that agent.
- Trap: the chat gets a closed question without its texts and pictures, and from an older page not at all. The card asks its machine for the whole question (`answeredQuestion`), and `chatAsset` finds the pictures in what was opened, for the session that opened it.
- Search asks the server to count with `agentText: "buttons"`, as the app does, so both read the same parts. An answer that its question shows has no row, so it is no result, also when one of the two is on a page that only the search has read. An older server counts the message for the agent instead; the total is then that of the results that can be gone to. Among the messages of the filter, a question counts as the agent's and an answer as the user's. While a chat is searched, the buttons show question and answer in full.
- Limit: where another client changed an answer while it waited, the server still searches the answer that was given first, in mt3 as here. The new words are then not found; the total stays that of the results that can be gone to.
- A question that comes while one is being read does not lay itself over it.
- Validation: `answeredQuestions.test.ts`, `sessionSearch.test.ts`, `conversationActivity.test.ts`, `hostState.test.ts`, `verify-answered-questions.mjs`, and `verify-live-answers.ts` against a real mt3 0.1.18-rev.11 server.

#### v0.3.28 — the question's window can be maximized, and can leave VS Code's

- As in T3 Code: **Maximize** and **Restore** (also a double click on the title, which used to bring the standard size back), and **Move to a window of its own**. That is an editor tab of the same chat that shows the question alone, moved out with `workbench.action.moveEditorToNewWindow`. The chat keeps its tab: a tab with a question is never taken for the chat's (`isChatTab`), so it marks nothing read, cannot move to the side bar, and a reference goes to the chat. It does take the commands of the message box, such as those of a table.
- The extension closes it when the question is answered or dismissed, here or elsewhere (the page of a hidden tab gets no state), and it is not restored after a restart. It asks the page first for changes that were refused, as those are nowhere else, and offers their words to copy. A second press brings the open one forward.
- The tabs of several questions stand near the answer: at the right under the options in the card, at the left over the message box in the window. The window's title is the question's name.
- Trap: moving a tab to another window loads its page anew, so which question it shows is written into the page (`data-question`), not kept in it.
- Validation: `verify-question-window.mjs`, `questionWindow.test.ts`. The move itself needs real VS Code.

#### v0.3.26 — how a question opens, and the buttons of its window

- `t3-vscode.questionOpensAs` (**One line**, **Card**, **Window**; a card is the standard), with the words of T3 Code. As one line a question leaves the message
  box to the message, as one that was put away. T3 Code keeps it with a computer's own settings, so here it is a VS Code setting, like the others of the composer.
- As a window it opens once for each question, in the view that has the keyboard; the extension keeps which ones did (`firstQuestionWindow`), as the same chat can
  stand in a tab and in the side bar. A view without the keyboard shows the card and waits until it gets it; a press on the card then means the card. It never opens
  while a message or another field is written in, and not later either. The side bar opens an editor tab, as its button does. Without fork features it is the card.
- At the upper right of the window stand only **Back to the card** and **Fold to one line**, as on any window. **Dismiss** has a row of its own over the message
  box. A question without a text beside it gives the whole window to the answers.
- Trap: only a check in the page tells who has the keyboard, and `focus` comes before or after the press that brings it. So the view waits a moment and looks for one.
- What is written in the card itself counts as well: a note that is open, or words of the user's own, keep the card when the setting changes to a window meanwhile. The words that a
  question comes with do not count.
- Validation: `scripts/verify-question-window.mjs`, `questionPlaces.test.ts`.

#### v0.3.26 — the question and the answer stand apart

- The question is a box of its own with 12 px below it. One 2 px line goes round what is being written and its open tab only: yellow for the answer, the accent color for the own message. Two lines side by side looked like a mistake.
- The question window has no **Answer** and **My message** tabs, no yellow line round its answer and a plain border: everything in it is the answer. What stays behind it in the chat is plain too.
- The button for the window is at the left edge of the question's title, away from **Dismiss**.

#### v0.3.25 — question and answer as one block, notes and a window (fork features)

- The answer has a box of its own in the place of the message box, which stays mounted behind it. The message box keeps the
  browser's undo, and text that arrives for it while it is hidden, or under the large question, is still one undo step.
- Notes go before the words of the answer as `Note on "…": …`, the form T3 Code writes and reads, so every server and agent takes
  them. Files of a note go with the question's files and are named in it.
- Size, place and split of the large question are kept once for this computer, not per question. A tab under 640 px is filled.
- A question that comes while the message box is in use stays folded, as in v0.3.24.
- The browser has one undo order for the whole page and forgets a field that is taken out or moved. A field that is only hidden
  would take the message box's Ctrl+Z. So an answer or note has a history of its own (`ownUndo.ts`, `fieldHistory.ts`): its last 150
  steps, a word being one, each with the selection before and after. It never uses the browser's, so opening one leaves what the
  message can undo and redo; only typing there ends the message's redo. Making the old edits again as native ones came first, and
  broke with an input method. A file in an answer was never an undo step.
- The browser still counts typing in an answer as steps, and would undo them from Find. It asks the field of the step first, so that is
  refused, the answers leave the page for an instant, which drops their steps, and Find's own step follows. `execCommand` asks nobody,
  so there the same is done before it. A step of the message while it is hidden or inert would be used up without effect and break the
  ones after it, so it is refused, or made and taken back at once.
- A tab, a heading or Escape tells the card whether to be open, never to turn over: the card can have been turned since it was drawn.
- Only the last choice counts: My message, or opening another one, ends an opening that is still on its way (`questionPlaces.ts`).
- At most one question is open and at most one is large, the same one. It alone takes digits and pictures of **Add to chat**, and none
  opens by itself under it.
- What comes in by itself (a reference, a late picture, a renamed label, words carried over) waits while an input method writes in any
  field, then comes in its order (`afterComposing`). It borrows the focus without focus events, so an empty note stays open
  (`borrowFocus`). VS Code empties the focus just before the window loses the keyboard, so an empty note that loses it to nothing waits for that loss before it goes. A part that is away is lifted for that instant; `data-away` keeps what is still wanted, as it can come back meanwhile. A late picture goes to the caret and never replaces what is marked by then. A comment knows its quote
  by `contextId`. Text cited while the answer is being sent goes nowhere. A message taken back by Edit from here stands above what is written.
- From the click on Send until it is done, the draft is held as it is sent (`holdDraft` in `composerDrafts.ts`). Every `updateDraft` waits
  by default; only what belongs to that message says `own`: its files, its text and its end. What waited goes into the next message, into
  this one when it was not sent, and with a first message into the new chat, each as one undo step. References from outside wait in the
  same list until the message box can take them, so there is no second one. Each save tells the host what waits (`next`), and the host
  clears only what was sent, so a tab that closes meanwhile loses nothing. This holds without fork features too.
- What waited goes where the view goes on. The host says so (`startedThreadId`) only when it moved the view, as a chat on another machine
  may not be listed when the connection goes; then the view and the text stay in the new chat, and a closed tab leaves it there as well
  (`followStarted`). Nothing waits without an end: `seek` tries again until the text is in, and only text the host does not have yet keeps
  a tab from moving. Only a message that was sent names a chat, and a new view does not take that name over from its source. Once a message
  is delivered while its send still runs, a save of the window keeps only what waits, as the window clears the message only at the end. A chat that takes no message (archived, or a provider's own helper) refuses a reference with the reason.
- That a message is being sent is known by the hold, not by the message box, so a box drawn anew stays locked. The lock is for the user:
  a picture that reaches the text during the send is a native edit, so undo still works when the message was not sent after all.
- A picture on its way counts for `/fork` as one that is there: it is a message then, and forks nothing.
- Coming back from Send, a file choice or a secret that could not be saved no longer takes the focus from another text field, such as Find
  or an answer. This holds without fork features too, as does Escape from elsewhere for the options of the narrow box.
- A refused answer is merged part by part with what the other view changed: text, each note, and the selection, option by option
  where several can be chosen (`mergeChoice`).
- Stacked, the answers keep 200 px, where T3 Code has 110: the box here has its own tools. In less, Submit stays and the rest scrolls.
- Messages sent while a question is open are not on its card any more, as T3 Code dropped them in 0.1.18-rev.2 (`replies`): they were
  mostly about something else. An older server may still send them; they stay in the chat.
- An answer begun with fork features stays reachable without them, in the card and page of v0.3.24. Its page covers the whole tab.
- Validation: `fieldHistory.test.ts`, `questionChoice.test.ts`, `heldAnswers.test.ts`, `questionWindow.test.ts`, `verify-fork-question.mjs`, `verify-fork-focus.mjs`, `verify-fork-late.mjs`, `verify-fork-held.mjs`, `composerDraftStore.test.ts`, `verify-fork-answer-undo.mjs`, `verify-question-while-writing.mjs`, real VS Code `verify-edh.mjs --answers-only`.

#### v0.3.24 — an option and own words together

- One option goes out as its value, an empty line and the words; several options as a list with the words last, as T3 Code's
  app sends them. Servers before 0.1.18-rev.1 pass this on as free text, so they get the option's label instead of a hidden value
  (`answersWithWords`). A question that
  takes only its options sends just the option.
- In the answer field digits are text, and Alt with a digit picks. Letters typed on an option go on in the field.
- `questionPlaces.ts` keeps which question is open, outside the card. Only an empty message box lets a new one open by itself,
  and an open one is never replaced.
- A question never takes the message box, the cursor or the focus (`verify-question-while-writing.mjs`). The one fault found:
  with Fork Features off, words of a question that closed unanswered moved the cursor when they joined the message.

#### v0.3.23 — question cards (fork features)

- One question at a time; what all questions share is folded from the second one on when that one has a part of its own.
  Dismissing asks. The card and its page over the chat are one component, so both show the same answer.
- Files go with the answer through `attachmentsByQuestionId`, which T3 Code has had since `questionAttachments`; cited text
  goes into the answer as a quotation. Reopening a dismissed question waits for a T3 Code with `questionReopen`.
- Validation: `verify-fork-question.mjs`.
- The extension host is the one owner of a half-finished answer (`heldAnswers.ts`). Views show it from the snapshot and send
  edits that name the revision they have seen; an older one is refused, and the card keeps what was typed.
- The key is the machine the card shows, the chat and the question's first request. Every edit names that machine and needs
  the chat open in that view on it. There is no other machine to fall back to: a guess once sent files to the wrong one.
- A chat's data is bound to the machine that supplied it, since two machines can have a chat of one id. When another one takes
  over, the old data and its stream go, and no answer shows, clears or goes out before the new machine's first snapshot.
- An edit the host refused stays in the view with its reason, over a change of chat and a move, until it is saved or discarded.
- Files are in memory only and go out on Submit, never before; the machine, the question and the switch are checked before
  each. Text, choices and the page shown are in `workspaceState`, which a window without a folder keeps over a reload too.
- The record goes when the server shows the question answered, on Delete, with the chat or its parent, or after 90 days.
  Nothing moves it into the message box: that needed a second owner, and lost or misdirected files each time.
- A question with a half-finished answer keeps this card while Fork Features are off.
- **Answer after all** needs a server with `questionReopen`.
- Validation: `heldAnswers.test.ts`, `questionAnswers.test.ts`, `verify-fork-question.mjs`, `verify-live-answers.ts`.

#### v0.3.23 — solid status colors

- Session states use the fixed `--status-*` colors, at full strength, with bolder text and icons, in the session list,
  tasks and subagent cards. v0.3.10 only removed their transparency; the colors still came from the VS Code theme,
  whose green has a contrast of 1.4 on a gray sidebar. Now each is at least 4.5 on the usual light and dark sidebars.

#### v0.3.22 — question cards show their context (fork 0.1.17-rev.4)

- A question card shows what the agent added to decide by, text, pictures and pages: first the card's own, then
  earlier replies ("You asked: …"), then each question's under its heading. Before, VS Code left all of it out.
- A page or picture opens only when the question itself names it. Servers that send no context look as before.
- Opening, enlarging, copying or reloading what the card shows never sends the answer; only **Submit answers** and the send keys do.
- Validation: `src/webview/questionContext.test.ts`, `src/host/chatAssets.test.ts`.

#### v0.3.17 — number keys answer a waiting question

- Number keys 1–9 pick that option of an open question card, as T3 Code does (its fix #50222 keeps those digits from typing into the composer instead). They work while focus is outside text fields and popups, apply to the question focus is in or else the first with options, and show as key caps beside that question's options. Digits typed in the composer or an answer field stay text.
- As with a click, a digit only selects: it neither moves to another question nor submits, keeping the fork's select-then-Submit rule.
- Validation: `src/shared/questionShortcuts.test.ts`; `scripts/verify-ui.mjs` checks a digit in the composer stays text, a digit after clicking the card picks the option without submitting, a digit past the last option does nothing, and one typed in the answer field stays text.

#### v0.3.15 — T3 Code 0.1.11 fixes

- A thread whose run failed shows Failed rather than Waiting while background work still holds it (#38968).

#### v0.3.14 — Stopping state and waiting on subagents

- Stop shows "Stopping…" and ignores repeat clicks for that run (T3 Code 0.1.10, `cbc68c9dc1`),
  re-enabling after 10 seconds if the stop never lands, or at once if the interrupt could not be
  sent. Force stop is unchanged.
- While a run has only launched subagents that are still running, the response header, its sticky
  copy and the screen-reader announcement say "Waiting on a subagent" / "Waiting on N subagents"
  instead of "Working" (`c8db8be305`).

#### Unreleased — screen reader turn announcements

- Narrate a turn's progress to assistive technology, matching T3 Code 0.1.9, so a screen-reader user
  can follow what the agent is doing without leaving the composer. Previously only a few individual
  rows carried `role="status"`, with nothing announcing the turn as a whole.
- A polite, atomic live region, visually hidden but still rendered so it is actually read. It
  announces only when the phrase changes and no more than once a second, because assistive
  technology queues every update and a fast turn would otherwise talk over itself.
- Anything waiting on the person wins — a secret request, then approvals, then questions — since
  that is the only state where the reader must act. A streaming reply says "Replying" once rather
  than narrating each chunk, and settles to "Assistant replied".
- Work in flight is announced by its own label, falling back to what kind of work it is.
- Validation: 10 unit tests in `src/shared/turnAnnouncements.test.ts`; `scripts/verify-ui.mjs`
  asserts the region is polite, is clipped away visually while still rendered, and announces a
  pending approval.


#### v0.3.7

- Show approval reasons, supported decline feedback, question previews and initial answers, and secret delivery information.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

#### v0.0.1

- Show the selected conversation's running state and pending requests.

#### v0.0.7

- Add static Working and Input/Approval badges for unopened workspace sessions.
- Deduplicate native notifications by pending request and open the affected conversation from the notification.

#### v0.0.9

- Reveal an existing session tab from the input notification instead of creating a duplicate.

#### v0.1.13

- Show Assistant · Working and the existing Stop button immediately after dispatch is accepted, before streamed output arrives.
- Keep one assistant header per run and pin only its status below the title while scrolling the active response; remove Working on terminal status.

#### v0.2.2

- Size the "Agent needs your input" card from the prompt font setting: question and option labels use the prompt size, while the heading, option descriptions and approval card body run one pixel smaller (13px by default) instead of the former 10–12px.
- Replace the single-line custom answer field with a textarea that grows with the answer up to 220px, then scrolls. Enter submits the answers as before, Shift+Enter inserts a newline, and Enter is ignored during IME composition. The card's 42vh scroll limit still applies to very long answers.
- Collapse the "Agent needs your input" card, approval card included, from its heading row to free space above the composer. The collapsed row shows the question header with its option count, or the approval's first command line, Enter or Space on the heading toggles it, and Escape inside the card collapses it. Each request remembers its own state, a new request always starts expanded, and re-expanding focuses the first answer control.

#### v0.2.5

- Fix conversations failing to load when an agent called T3's `request_secret` tool; the vendored T3 0.0.45 contracts rejected the `secret_request` transcript item sent by T3 0.1.1.
- Add the `secret_request` turn item and `secrets.answerRequest` RPC to the vendored contracts, matched to T3 0.1.1 server source.
- Show a docked "Agent needs your input" secret card with a masked input, Save and Decline. The transcript row reads "<label> · Saved securely and kept private", "Declined", "Request ended", "Waiting for your answer" or "Waiting for an answer in the original thread".
- Keep the entered secret only in the card's component state; it is never logged, persisted, drafted, or included in host state or error messages.
- Transcript items of a type this version does not know (from a newer T3) decode into a "Unsupported item (type …)" notice instead of failing the whole thread; a known type with malformed fields still fails.
- Validation: typecheck clean; 462/462 unit tests pass (new: `src/host/secretRequest.test.ts`, `src/host/unknownTurnItem.test.ts`). Live verification against the real T3 0.1.1 server in an isolated home with GPT-6 Luna (low effort) via `scripts/verify-secret-request.ts`: secret item decoded, pending card listed, save recorded as `saved`, repeat answer rejected, agent resumed, and the secret absent from host snapshots and server logs. First fresh-context Sonnet regression review of the secret-request change: no blocking findings; two minor findings fixed (malformed-id error text, focus after a failed save). Final fresh-context Sonnet regression review of the full 0.2.5 candidate against `a9d036d`: APPROVE, no blocking findings; it also confirmed `pnpm build`, an unchanged VSIX file list (the verification script is not packaged), `preview: false`, and no measurable decode cost from the fallback. Waiting/notification status for a pending secret comes from T3 0.1.1, whose thread shell reports it as a `user_input` `pendingRuntimeRequest`.

### Link requests

#### v0.3.7

- Choose an already linked environment or a known paired machine in the request picker; new links still require a pairing code.
- Review a requested machine link, choose access and enter an address and pairing code, use an existing environment ID, or decline. Resolved requests show their outcome.
- T3 reference: `packages/client-runtime/src/linkRequest.ts`.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

### Message navigation rail

#### v0.3.15 — T3 Code 0.1.11 fixes

- The hover preview shows a quoted text's words instead of its raw citation link (#38250).

#### v0.3.14 — long jumps land on their message

- A jump from the rail re-aims for a few frames until the chosen message is on screen. Rows between
  the old position and the target still had estimated heights when the list chose its offset, so a
  long jump (for example Home, then End, right after earlier pages load) could stop short and leave
  the target unrendered. Found as an intermittent `verify-ui.mjs` failure that also occurs on v0.3.13
  (`main` 2/360 in a stress loop of that step); with the fix 0/720. "Jump to latest" already
  corrected for this by snapping to the real bottom.
- A newer navigation (another rail jump, Latest, a search or source reveal, wheel or touch scrolling
  outside the rail) cancels an older jump's re-aiming, and each retry looks its row up again so
  history loading mid-jump cannot send it to the wrong message. Stress loop after these changes:
  0/360 under 2x CPU throttling. Two fresh reviews approved with nits; all should-fix items applied.

#### v0.0.8

- Add prompt/response previews, wheel and keyboard navigation, instant jumps and a Latest action.
- Default to the left rail and offer Left, Right and Off in native Settings.
- Preserve drafts, history pagination and reading position while replies stream.

#### v0.3.3

- Show when each prompt was sent in the top-right of the hover preview: Today, Yesterday or "N days ago" (by calendar day) for a week, then the full date in the configured date format, each with the time in the configured 12/24-hour style; hovering it shows the exact time.
- Centre the rail vertically in the transcript with equal top and bottom insets; it previously sat 30px below the top and 44px above the bottom, below the "load earlier" button.
- Validation: typecheck clean; 575/575 unit tests (calendar-day labels, a future stamp and a daylight-saving span, checked under UTC, America/New_York and Pacific/Auckland); the browser fixture rendered the preview time and equal rail insets. `scripts/verify-ui.mjs` stops at an unrelated subagent-archive check that fails identically on `e93e17a`. Fresh-context Sonnet regression review against `e93e17a`: APPROVE WITH NITS; its nits (ellipsis for the time in 170px previews, future-stamp and DST tests) were applied.

#### v0.3.4

- Centre the rail in the whole conversation, not just the transcript above the composer. Wide views centre the composer column, so the rail now runs past it to 44 px above the bottom edge. Where the composer runs underneath the rail (narrow views), the rail stays centred above it. The rail is drawn in the conversation area rather than inside the scrolling transcript.
- Load earlier messages on their own once the reader scrolls or wheels up to the top (within half a view), and keep loading while a short page leaves the reader there. Only the reader's own input starts this, so opening a conversation loads nothing extra. The header button and the rail's ⌃ stay for retries after an error.

### Side chats

- v0.3.15 · Ported T3 Code 0.1.11 side chats for servers that advertise them. Start with `/side`, `/btw` or the thread menu. Side chats open beside the main conversation and fold its inherited history. Add a used side chat to the main composer from its tab or the `@` menu. Sessions nests side chats under their parent and shows when one needs input or approval.
- v0.3.15 · Closing an unused side chat keeps it while its draft holds anything (T3 Code deletes it with the draft), as the extension does for other untouched chats. Archiving the main chat clears drafts only of side chats the server archived with it; one still running work stays visible and keeps its draft. In a side chat the message rail skips the folded main-chat history. `/side` after a **Replying to** chip starts a side chat that carries the reply, as in T3 Code.

#### v0.3.23 — turn a side chat into a session (Fork Features)

- **Turn into a session** makes a side chat an ordinary session where Fork Features is on and the thread's server
  advertises `sideChatPromotion`. Its open tab and draft stay, and closing the tab no longer deletes it when unused.
- Validation: `src/host/forkThreadActions.test.ts`.

### Subagent conversations

#### v0.3.25 — what still runs, with its own Stop (fork features)

- A bar on the message box names helpers, commands and tasks. Stop appears only in the opened list, away from the arrow at the left.
- What stops asks for a second click, and an armed button forgets it when its target changes. T3 Code's setting turns this off.
- A Stop ends what was there at the first click, and the host decides what that is, never the window: a list can hide a helper by its tag, and a
  card may not know its conversation. The first click asks for a name (`nameStop`), the second gives it back, and `stopSender` in
  `hostState.ts` looks again right before each command. Whatever began since, on any level, stops nothing more and says so. Without a name both
  stop methods refuse. An accepted message that got its run is no new work. One gap is the server's: `thread.stop` cannot say
  which run it means, so a run that starts while the command is on its way is stopped too.
- `keepHelpers` goes out only to 0.1.18-rev.1 and later. An older server would stop the helpers too, so Escape does not stop there.
- Escape twice counts only while the user just writes: the focus is in the message or an answer, and nothing is open in the header, on the
  message box or over the page, nothing waits for the user but a question, and no queued message is edited (`onlyWriting` in `stops.tsx`). The rule asks what
  is there, not what closes, so a new surface blocks the stop without being named; the button of one in the header or on the box has
  `aria-expanded`, and all that `PendingRequests` draws counts as waiting. `verify-fork-escape.mjs` presses every button there. What shows without having the focus, such as suggestions, a
  hovered picture or the scheduled tasks, closes on Escape from wherever the focus is (`useEscapeCloses`).
- Validation: `namedStops.test.ts`, `threadParity.test.ts`, `verify-fork-stopping.mjs`, `verify-fork-escape.mjs`, `verify-fork-focus.mjs`.

#### Unreleased — the parent shows what it is approving

- The card no longer offers a blind **Approve**. It showed only the request kind and the child's
  title, so a reader could approve a command they never saw. Approve appears only once the request
  itself is on screen, behind an explicit **Show request**; Decline and Open conversation stay.
- The request is fetched only when asked for. Firing a query per card meant a round trip for every
  delegated approval on screen, which also made `scripts/verify-views.ts` fail about one run in
  four; six consecutive runs are clean with the lazy fetch.
- The on-demand response path is narrowed to what the feature needs: an approval, accept or decline
  only, on a conversation the reader actually sees as a descendant. It had accepted any decision —
  including the standing `acceptForSession` — or free-form answers, for any conversation in the
  workspace. Anything else requires that conversation's own tab.
- The authority check reuses the same derivation the snapshot uses rather than building a whole
  snapshot per call.
- Validation: `src/host/pendingRequests.test.ts` covers the detail read, accept, and refusal of a
  standing grant, of answers, of an unsurfaced request, of a non-descendant and of a thread outside
  the workspace.

#### Unreleased — answer a child's approval from its parent

- A delegated conversation's approval can be approved or declined from its parent, matching T3 Code
  0.1.7's child approvals. Snooze and wake already accounted for them; answering still meant opening
  the child's own tab.
- Only approvals are surfaced. A child's *question* stays with the child, which is where its answer
  panel and its full context live.
- Descendants are walked transitively, so an approval several levels down still reaches the ancestor
  being read, and the parent's own requests are always shown first.
- Answering a child needs no subscription to it: the host reads that conversation's projection on
  demand, having already proved the conversation belongs to this workspace. A request the child does
  not actually hold is still refused, as is a thread outside the workspace.
- Validation: `src/host/subagents.test.ts` covers the parent surfacing an approval and a question
  staying with the child; `src/host/pendingRequests.test.ts` covers answering an unsubscribed child,
  a missing request and a thread outside the workspace.


#### v0.3.11

- Keep finished tasks delegated to another machine beneath their parent after the parent is opened. A long parent's history arrives windowed (only running tasks and tasks from recent runs), so older completed remote tasks dropped out of the parent's task list and their conversations showed as top-level sessions. Children that name their parent (`delegatedFrom`) are now always nested; the parent's own task record still wins when present.
- Validation: typecheck clean; 741/741 unit tests plus a dedupe/Stop test for a child named by both the task list and `delegatedFrom`; the new windowed-parent test fails without the fix. Fresh-context Opus regression review against `v0.3.10`: APPROVE WITH NITS, native undo unaffected; its missing-test nit was applied. Accepted: a child whose task was removed from the parent still nests by `delegatedFrom`, as it already did before the parent loaded. Real VS Code native-undo gate (`verify-edh.mjs --undo-only`, invisible Xvfb, rich fixture seeded): 11/11 PASS on the exact source. Local test VSIX `target-installer/t3-vscode-0.3.11.vsix` built; not installed or published.
- Published v0.3.11 to the stable channel from `a1df563` on November 3, 2026; annotated tag and GitHub release carry the exact VSIX and checksum, and the Marketplace package digest matches. See [publication record](publishing.md#0311-release-channel-publication).

#### v0.3.7

- Offer Stop for eligible running subagents in Sessions and transcript cards, including supported remote children.
- List delegated tasks on other machines beneath their parent. Paired children open on their own machine; unpaired tasks show their status and a pairing hint.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

#### v0.2.0 — local follow-up

- Worktrees uses the existing Sessions hierarchy: ordinary parent conversations contain collapsed Subagents groups, nested children retain their parent even across checkouts, and search expands matching ancestors. Tooltips retain the child's actual working directory. Checkout counts exclude subagents; orphaned subagents never become ordinary top-level rows.

#### v0.0.1

- Render typed subagent items and offer a link to their child conversation.

#### v0.0.8

- Show a compact status hover card with the provider/model, elapsed time and available progress details.
- Open the child conversation from its row and provide a Subagent of link back to the parent.
- Nest subagent sessions under their parent with collapsed branches and expand search ancestors to expose matching children.
- Retain separate Active, Settled and Archive trees with parent context for children in a different section.
- Keep provider-native child conversations read-only while app-owned children accept follow-up messages.


#### v0.1.21

- Show the working badge for a subagent whose run is driven by its parent. Its own status lags that run, so the sidebar read it as idle while the transcript card showed it running; both now share one predicate.

#### v0.1.22

- Keep active, settled and archived subagents nested beneath their ordinary parent only. Load archived descendants when expanding a session; exclude orphaned or malformed subagent lineage from main lists and counts while retaining ordinary forks as independent conversations.

#### v0.2.2

- Fix the sidebar Working badge disappearing from a parent thread while a delegated subagent (T3 `delegate_task` child thread) was still running: the server only reports each thread's own run status, so a parent whose run already completed, or whose steer run had just finished, read as idle even though the subagent it spawned kept going. The sidebar, the Worktrees list and anything else reading `threadIsWorking` now fold in any visible, non-archived, non-settled descendant subagent's working state and its earliest start time, so the badge and elapsed timer keep tracking the parent for as long as any descendant is busy. A parent that is only waiting on a descendant now reads "Waiting on subagents" instead of "Working", with the same icon and timer.

#### v0.2.4

- Fix the v0.2.2 descendant scan missing a delegated subagent once its own child thread record settles after its first run, even though the parent's transcript still shows the subagent card as "Running": the server's own post-settlement background roster (`pendingBackgroundTasks`) is now read per thread and surfaced as `backgroundWork` (subagent/monitor/task/command counts plus `holdsCompletion`), the same roster T3 Code's web sidebar already consumes. A thread whose own run is idle but whose roster holds completion, or whose own transcript still shows a running subagent turn item (a fallback for servers without a roster), now reads as a calm, muted "Waiting" state — distinct from the spinner-style "Working" badge, which is reserved for the thread's own active run. Precedence is Input/Approval > Working > Waiting > nothing, matching T3 Code's sidebar. A command left running in the background (e.g. a dev server) does not hold a thread as Waiting.
- Waiting counts its elapsed time from when the thread's own run ended, since the roster carries no per-task timestamp; archived and settled threads keep their own label even with a stale roster. Fresh-context regression review (Sonnet) flagged both; fixed with a unit test.

#### v0.3.1

- Provider-run subagents (for example Claude's Task tool) show **Working** with elapsed time in Sessions while they run, like their parent. Status comes from the parent session, which loads while it is expanded.
- An expanded session lists running subagents under **Running** and folds finished ones under **Past** when it has both.
- Failed subagents show a **Failed** marker; cancelled or interrupted ones show **Stopped**.
- Regression review: an independent fresh-context review of v0.3.0..v0.3.1 found no blocking regressions. Its findings were fixed and re-reviewed: only provider subagents take their status from the parent (app-owned subagents keep their own run status), only expanded sessions with subagents are watched, a closed chat-tab history releases its watches, and Failed/Stopped are announced to screen readers. Checks: typecheck and 549 unit tests.

### Untouched chat cleanup

#### v0.2.0

- Retain empty conversations already bound to a worktree so failed setup can be retried. If creating parallel conversations fails before setup starts, remove only the newly created, still-untouched siblings and preserve the source draft.

#### v0.2.0 — local follow-up

- Clean up untouched worktree new-chat tabs just like root chats. New chats bind their directory immediately and publish a branch only when preparation starts, so deleting an unused chat does not qualify its checkout for T3's worktree-on-delete cleanup. Preserve typing, references, external metadata/content, other open surfaces and failed preparation attempts.

#### v0.0.8

- Delete only newly created empty conversations when their last chat surface closes.
- Preserve chats after typing, adding an attachment/reference, sending, managing the thread or opening it in another chat surface.
- Recheck durable server content and metadata before deletion, preserving external renames/pins and preexisting empty conversations.

#### v0.1.13

- Keep a rejected first send in its original unsaved composer and remove only its newly created, untouched empty thread.

## Composer and attachments

### Compact composer

#### v0.3.34 — the box knows at once where a key took the cursor

- `verify-fork-recall.mjs` failed now and then with "The cursor stays at the start". Nothing had moved the cursor back: the browser tells
  of a moved cursor up to a frame later, and until then `MessageField` said the old place. It now looks when the key is let go, by the
  same way (`catchUp`) as before each key, so nothing new goes into undo.
- Validation: the check holds the browser's report back, so it no longer depends on luck.

#### v0.3.33 — links by pasting in answers and notes

- An address pasted over marked words makes them its link also in the answer to a question and in the note on an option, as in mt3. One undo brings the words back, marked as they were. It belongs to Fork Features, like the other formatting of these two fields.
- They stay plain text fields: the Markdown `[words](address)` shows, and the cursor stands right behind it. `linkMarkdown` in `composerEditing.ts` makes the link and `markdownField.ts` puts it in as one step of the field's own undo.
- What cannot be a link is replaced by the address, by the rules of the message box. One differs: part of the words in inline code is replaced too, as plain text cannot split the code around a link. The whole code with its backticks can be one.
- Trap: VS Code pastes through `execCommand`, which refuses another one inside it, so the link goes in right after the paste.
- Validation: `composerEditing.test.ts`, `verify-fork-answer-undo.mjs`, and `verify-native-undo.mjs`, which pastes from the computer's clipboard into both fields in real VS Code. The gate shows the page a question that no agent asked, so it needs no model for this.

#### v0.3.30 — links by pasting

- As in mt3 0.1.18-rev.11: an address pasted over marked words makes them its link, `[words](address)`, and a bare address is drawn as a link once the cursor has left it. What is sent and copied stays Markdown.
- Words that cannot be a link are replaced, as before: where they touch a link or an address that is there, over a line's end, in a code block, with Ctrl+Shift+V, or when more than an address is pasted. Words in inline code become a link that keeps the code, as in mt3.
- The shared `linkSelectedWords` would put a link into a link when words inside one are marked, so `MessageField` refuses that before it.
- The link goes in as one replacement of the words, not as two insertions around them: after undo, redo, undo and redo the cursor would else stand inside the link. Each paste is one undo step and one redo step, by itself, and nothing beside the text (pictures, a draft's time) changes with it.
- Only the message box did this at first; the answer to a question and an option's note followed, see above.
- Validation: `verify-message-links.mjs`, `verify-composer-undo.ts` and `verify-native-undo.mjs`, which pastes from the computer's clipboard in both kinds of tabs.

#### v0.3.27 — tables in the message box

- **A table is a table in the box**, as in T3 Code: the button after the lists puts in three columns and two rows, and a table pasted from a web page, a spreadsheet or Markdown becomes one, as does one typed by hand or left in an old draft. Code with tabs stays text, and in doubt so does anything with tabs. Enter with several cells marked goes into the first one. The schema, the keys and the commands are T3 Code's (`composer-editor/tables`), and what is pasted is read by a copy of its `pastedTable.ts`.
- Tab and Shift+Tab go from cell to cell, Tab in the last one adds a row, Enter makes a line in the cell (`<br>`), and the arrow keys leave the table at its edges, also above one that begins the message. Thin strips with + stand beside and below it while the cursor is in it. A wide table scrolls by itself. In a cell the buttons for lists, quotes and code blocks are off, as they have no place there.
- **A right-click on a cell** adds a row or a column on one side of it, and below a line removes the row, the column or the table. These are rows of VS Code's own menu, like those of a numbered list, and for the same reason.
- The message stays Markdown, with `\|` for a bar in a cell. **This is the one text the box writes anew:** a table by any other hand gets T3 Code's spacing when it is opened, nothing around it changes, and once written it stays (`onlyTablesDiffer` in `messageDocument.ts`). What is stored therefore follows the box (`load` in `MessageField.ts` tells of it), or each drawing would load the text again.
- Traps: Markdown takes the line right below a table for its next row, so a pasted table gets empty lines around it (`apart`). Any edit inside one cell goes into the document itself, not through the Markdown, because a cell loses the space at its end there, and typing goes on behind it. Text that comes into a cell is made to fit (`fit`): a bar or a line would break the row.
- Without a table a key costs what it did. In a table of 30 rows with 20,000 characters around it, a key takes about 8 ms, and in a label's words about 6 ms. The page grew by 42 KB (13 KB packed).
- Validation: `verify-message-tables.mjs`, `messageDocument.test.ts`, and the tables in `verify-composer-undo.ts` and `verify-native-undo.mjs`, there with VS Code's own menu.

#### v0.3.28 — the pencil of a label always shows

- Before, it came with the pointer, except on a label without words.

#### v0.3.27 — the words of a label are edited in the text

- A click on the words of a picture's label or on the comment of a quote's puts the cursor there. Typing, Backspace, copy, cut and paste work as in a field of one line that wraps, and the arrow keys go in and out at both ends. Enter and Escape leave it. The pencil at its end and a double click open the window as before. Your own words always show in full. What a quote said stands before them, short and gray.
- Typing without a pause is one undo step, unlike in the text, where each key is one: T3 Code's rule for a label. Undo and redo go across the label's border, and a picture knows every word it gets back (`withNames`): its label is only a label for words the picture once had.
- A comment that holds formatting or more than one line shows in full without its marks, and a click opens the window, as there it can be edited whole.
- Different from T3 Code: a picture's label keeps its tiny picture, a quote's label keeps its icon and number, and an emptied label says "Picture". The window has a plain text field without pictures.
- **A comment can name a picture** when T3 Code's own box wrote it. The label shows its words, the window shows `[Image 1: words]`, and **Edit description…** opens that comment. It keeps the picture's link, so whatever gives a picture another id has to say so there too (`renamePictures`): before, the sent comment could mean another picture than its number. Such a picture stands above the text like one without a label and stays when the quote goes.
- A copied label that is pasted into another one, or into a window, gives only its words. The keys right after a window closes belong to the text, also after Escape in a quote's, which used to leave them nowhere.
- Traps: the words are a field inside the field, so they have to hand over the keys of the message (`pass`), and undo reaches the box from there (`ownUndo.ts`). An `@` in them opens no menu. Of two labels that touch, a click on the second used to open the first (`activateInlineReference`), which was so before this.
- Validation: `verify-label-words.mjs`, `pictureLabels.test.ts`, `quoteWords.test.ts`, and the labels in both undo checks.

#### v0.3.27 — list numbers, and lines of code that run on

- **A numbered list closes its gaps** when an item goes or moves, and two lists that meet become one, as in T3 Code (its `ComposerListNumbersExtension`). Only an edit of the person's does this. A text that a program puts into the box, such as a draft or a sent message brought back, keeps the numbers it has, so nothing changes in a text nobody touched.
- **A right-click on a numbered item** continues the numbers from the list above, starts again at 1, or asks for a number. The rows stand in VS Code's own menu beside Cut, Copy and Paste, because a page cannot add to that menu and a second one would take those away. The page says with `data-vscode-context` which rows make sense at this place; the others are left out. Each is one undo step. With the menu key it is the item the cursor is in.
- **A code block can turn its line wrap off**, with a button in its corner. This is only how the box shows it: it is not in the text and not kept.
- **A key press no longer draws every label anew.** With 30 pictures each one was drawn again on each key. They are drawn only when something they show changes (`drawChip` in `Composer.tsx`). Trap: anything new that goes into it must keep its identity between two keys. `verify-picture-menu.mjs` fails if it does not. The other fault T3 Code had, measuring a long text line by line on each key, was never here.
- Found by a check on a busy machine, and older than this version: after the large question closed, what was typed could land at the start of the message. The browser's own `focus()` puts the cursor there before the editor writes its place. Give the message box the focus only with `MessageField.focus()`.
- Validation: `verify-message-lists.mjs`, `verify-picture-menu.mjs`, `verify-fork-focus.mjs`.

#### v0.3.26 — a link shows as its words

- A web address or a file written `[words](target)` stands in the message box as its words, in a label with a globe or a file. A click opens it: the web through
  VS Code, a file in an editor, at its line. Ctrl/Cmd+click puts the cursor into it, and while the cursor is there the Markdown shows. What leads nowhere can only be
  edited. It was hard to read a message full of addresses, and T3 Code draws links the same way.
- The text does not change: the link is drawn over its Markdown (`links.ts` of T3 Code), so stored, sent, copied and undone text is what was written. Only a pasted or
  dropped text that ends in a link gets a space behind it, as in T3 Code, in the same undo step; in code it does not.
- Traps: T3 Code shows a site's own icon, which it loads from the web; here it is always the globe. What stands in the text for a chat, a file or a picture is written as a
  link too and stays a label of its own. The Markdown behind the words has the font size 0, so the browser still finds places in it.
- Validation: `scripts/verify-message-links.mjs`.

#### v0.3.26 — T3 Code's own message box

- The message box is T3 Code's editor (Tiptap and the shared `client-runtime/composer-editor`), not a plain text field with colors painted behind it. Files,
  sessions, skills, quotes, replies and pictures are square labels inside the text, and Markdown is formatted while it is typed. The strip of chips above the text is gone.
- **The Markdown text is the only truth.** Stored, sent, queued and copied text is the same as before, byte for byte, so old drafts open and every other client reads
  it. `messageDocument.ts` builds the document from the text and keeps what the document cannot write back exactly (an unusual list marker, a trailing space)
  as plain characters. All positions outside `MessageField.ts` are places in that text.
- **Undo.** VS Code sends Ctrl+Z to the page as `execCommand('undo')`, and the browser's undo knows nothing of this document. So the field takes the keys, that
  command and the browser's own undo events itself (`ownUndo.ts`), and has a history of its own. One key is one step, as `verify-native-undo.mjs` asks; T3 Code
  joins what is typed within a second. Every insertion goes through `MessageField.replace`, one step each.
- **What belongs to the text goes with it.** A draft's time, the lines a file label stands for, a quote's comment and the message replied to are not in the text, so undo used to bring
  back the text alone: a message could go out at a removed draft's time, or with another snapshot. An undo step now carries what the edit changed there (`draftBeside.ts`), as it already
  did for pictures. `updateDraft` compares before and after in one place, so a new kind of label needs nothing more. T3 Code gives each file and quote an id and keeps
  what was removed by it; here a file's label is only its name and lines, and two snapshots share it. The numbers of quotes change in the same step (`numberQuotes`).
- Trap: a change beside the text that cannot be seen, as a new name for a file the text no longer holds, must be no step, or one Ctrl+Z seems to do nothing. After an undo no
  effect may rewrite the text, or redo is lost (`historyText`).
- Trap: for 200 ms after it gets the focus the editor library takes a cursor at the very start for the browser's doing and puts it back, so a quick Ctrl+Home had no effect (`trustKeys`).
- Traps: `replace` checks that the new document is the wanted one, as a slice can fit in another way than it stood (`leaveExact` in `extensions.ts` keeps the list
  repair off it). The browser reports a moved cursor late, so every key first reads it (`catchUp`). All the text marked from the first to the last letter
  means the whole Markdown, with the list marker it begins with. Playwright's `fill` and dictation put words in with the browser's own marking, which can
  differ from the editor's (`insertWords`). The editor's own shortcuts are off: VS Code hears each key after the page.
- A line's direction is worked out only where the text has right-to-left letters; for each line of a long text it cost 40 ms a key. In 50,000 characters a key
  takes 30 to 60 ms, most of it the browser's layout. Tiptap's own `delete` extension is off for the same reason: it works out every deletion again. An
  insertion sets the cursor in the same step, or the marks around it would lay open every bold word of the text.
- A label is removed with Backspace or Delete, as in T3 Code; a picture or file leaves with its label and comes back with undo. A click opens what a label
  stands for; Ctrl/Cmd+click on a quote opens its comment. The answer fields of question cards stay plain text fields.
- Validation: `verify-fork-message.mjs`, `verify-undo-belongings.mjs`, `messageDocument.test.ts`, and the undo and composer checks that were there before. `scripts/messageBox.mjs` gives those checks the
  field's `value` and selection.

#### v0.3.26 — the up arrow brings back sent messages

- As in T3 Code: Up in an empty message box brings back the last message the user sent in this chat, more presses go further back, Down goes forward again and
  empties the box after the newest. It goes on only while the text is unchanged and the cursor is on the first (or last) line, so a message that was edited is
  a draft of its own. A press at the oldest loaded message loads one older page.
- `messageHistory.ts` turns a sent message back into what the box held: quotes, files, sessions and files of other machines are labels again, and sending it
  unchanged gives the same text. Pictures, attached files and replies do not come back, as in T3 Code. Messages of agents, scheduled tasks and guests are left out
  (`fromOther`, worked out by the host); of an answered question only the user's own words count.
- Each press is one undo step (`verify-fork-recall.mjs`, and `sent message brought back` in `verify-native-undo.mjs`).

#### v0.3.26 — long pasted text becomes a file

- As in T3 Code (the shared `text-paste`), pasted text of 32 KB or more, or less when the message has no room for it, is attached as `pasted-text.txt`, with its label
  at the cursor. A line above the box says so for eight seconds; Ctrl/Cmd+Shift+V keeps a paste as text.
- The upload is named `pasted-text` to the server (`uploadedAs`), so an agent gets it as the text it is. The mark stays with the draft (`pastedText`), also when the
  upload has to be made again on another machine.
- The answer fields of question cards keep long text as text.

#### v0.3.26 — large pictures get smaller, HEIC photos work

- As in T3 Code: a PNG or JPEG over 2,000 pixels on its longest side is made that long before it is uploaded, a picture over 10 MB is compressed, and a HEIC
  photo becomes a JPEG. It holds for pasted, dropped, cited and chosen pictures and for files in answers. The setting "Resize Image Attachments" keeps the size.
- `src/webview/pictures` is a port of T3 Code's `imageCompression` (color profiles kept, work done in a worker). The file dialog is the extension's, so
  `pickAttachments` gives pictures to the page, which prepares them and uploads them.
- The HEIC decoder (`heic-to`, LGPL-3.0, 3 MB, as in T3 Code) is `dist/heic.js`, which only the first HEIC photo loads.
- A file that cannot be read as a picture keeps its label and says why, where T3 Code adds nothing.

#### v0.3.26 — projects and models in the `@` menu

- As in T3 Code: `@` also finds the projects of the chat's machine and the models of its providers, after the sessions and before the files, and the filter row has "Projects"
  and "Models". Without a filter they only show for a query that names them. A chat without models or other projects has no such filter.
- Trap: a project's path is written its own machine's way. Its address is made that way too (`fileUrlOf`), as Node would put `D:\work` below the extension's own folder on Linux, and a
  link to a file of a machine with other paths still opens the local copy (`localPathForThread`).
- A model goes into the text as `model:<provider>/<model>` and shows its name on the label; a name the machine no longer has stays plain text. A project goes in as a link to its
  folder with the whole path, as every folder outside the chat's checkout does; with a shorter path the label would be written again, which made a second undo step.
- Trap: one model name can belong to several providers, so a sent message looks for the name together with its provider. A pair the machine does not have stays as typed.
- Validation: `verify-fork-mentions.mjs`, `composerSuggestions.test.ts`.

#### v0.3.26 — Cite and describe pictures

- As in T3 Code: a picture of the conversation has "Cite" in its menu and in the large view (it was "Add to chat"). It goes into the message with its number, and the window for its
  description opens. Cited again, the same picture gets its label once more, with the words it has now, and no second upload. An open answer takes the picture without words, as before.
- `t3-vscode.describeNewPictures` ("Describe New Pictures", off) opens that window for every picture that is pasted, dropped or picked, one after the other. Words that were marked for a
  picture are its description already. Escape is about all of them; a click beside the window now keeps the words, as in the app.
- Trap: the same picture is known by what is in it before it was made smaller (`origins`), not by name and size, which two screenshots can share. A reload forgets that; then it is only
  known if it was small enough to stay as it was.
- Trap: the large view must give the focus back when it closes. Without that Escape no longer reached the description window below it.
- Validation: `verify-fork-add-to-chat.mjs`, `verify-picture-labels.mjs`, and a picture cited once and again in `verify-native-undo.mjs`.

#### v0.3.26 — permissions beside the model, always

- The permission mode was a browser list with its own font, arrow and spacing, and in a narrow box it hid in an overflow menu. It is now a button like the model's (`PermissionPicker`), with T3 Code's names, a hint and a menu that says what each mode does; a narrow box shows its icon. The overflow menu holds only the worktree.
- The writing fields take the editor's background, as in T3 Code.
- A menu of the message box closes when the box is put away for a question (`useClosesWithAnchor`): it is drawn above the page and kept the keyboard, so the next Enter chose a mode.
  The keyboard is then nowhere, not in the answer: a key meant for the menu must not send one.

#### v0.3.25 — List assist is a picture (fork features)

- List assist stands as a picture after the list buttons, gray while on, as in T3 Code. Without fork features it stays the words at the right end.

#### v0.3.25 — Add to chat for pictures (fork features)

- A picture of the conversation goes through the same path as a pasted one, so it is one undo step and has a label. It goes into the
  answer while that box is open. Where it goes is decided at the click, not when it is ready. A picture that is in the draft already does not offer it.
- Validation: `verify-fork-add-to-chat.mjs`, `verify-composer-undo.ts`.

#### v0.3.23 — the cursor stays after an editor reference

- The reference is sent before its tab is revealed. VS Code then takes the focus to its own frame, and when the box already
  had it, does not pass it on: the page hears of the loss and of nothing after it. `keepCursor.ts` answers that one loss
  within a second. A key, a click in the chat, another tab or chat ends it first. Only a click elsewhere in VS Code within that second can be undone, once.
- Validation: `keepCursor.test.ts`, and a late reveal in `verify-native-undo.mjs`, which failed every time before.

#### v0.3.23 — row below the message box (fork features)

- Machine, checkout and branch moved out of the box into a 22 px row below it, with the columns button at its end. The
  controls are the same components. In a narrow side bar the machine shows its icon and the branch goes first.

#### v0.3.14 — unsent question answers are kept

- Text typed into a question card is appended to that conversation's draft, after a blank line, when
  Stop or a provider timeout closes the question unanswered (T3 Code 0.1.10, `94f7984d2c`). With the
  panel focused it lands as one native edit (one Ctrl+Z removes it; earlier typing stays undoable)
  and focus returns to where it was. When the panel is not focused it is a plain draft write, so the
  panel never takes keyboard focus from the editor; the text still lands, but that message box's
  undo history (including earlier typing) starts over from it.
- If sending an answer fails just as Stop closes its question, the answer is carried into the
  message box instead of being lost.
- An answer being sent is no longer copied as well if Stop lands mid-send; answers for questions
  answered elsewhere are dropped; the host reports at most the 20 most recent unanswered questions.
- Covered by `scripts/verify-composer-undo.ts`, and in real VS Code by `verify-edh.mjs
  --requests-only`: a live model (GPT-6 Luna Low) asks a two-option question, the test types a draft
  and a custom answer, clicks Stop, and checks the carried text, one-step undo/redo and earlier typing.
  It passed against an isolated T3 Code 0.1.10 server. It is not part of the packaging undo gate,
  which stays deterministic (no provider question). The test clears VS Code's "needs your input"
  notification first, because that toast covers the composer corner where Stop sits.

#### Unreleased — read-only while a draft restores

- The message box is held read-only, not disabled, while its draft restores. Toggling `disabled`
  clears a live textarea's native undo stack; a failed periodic restore on a draft in use did that.
  Found when the 0.3.12 release gate failed 3/3 on a second machine ("a send must not toggle the
  textarea's disabled attribute") on a new chat's first send. That failure did not reproduce here,
  even in a fresh home on the earlier source, so its exact trigger is unconfirmed; the gate now logs
  each `disabled` change with whether the box was still mounted.
- Paste, files and drop still refuse while restoring (they check the composer's `disabled` state),
  and programmatic edits bail on `readOnly`, as during a send.
- Validation: a page-wide `verify-ui.mjs` check with a delayed restore fails on the earlier source
  and passes with this change; native-undo gate 12/12 in a freshly seeded and a long-used home.
  Fresh-context Opus review: OK to package. Known minor issues it noted: a click while restoring can
  drop the saved caret; choosing Ultrathink while restoring can replace the restored draft (pre-existing).

#### Unreleased — resizable message box

- A grip on the composer's top edge sets a fixed message-box height, kept per view. It uses the same
  separator as the machine list: drag, arrow keys or Home/End. Double-click returns it to growing
  with the text up to 220px. The height is capped at 70% of the panel.
- The grip only sets a size, so typing, paste and native undo are untouched.

#### v0.3.10

- Keep real VS Code image paste and rich clipboard references in native undo history. VS Code forwards Ctrl+V through `execCommand('paste')`; replaying `insertText` inside that command is rejected, and the old `setRangeText` fallback loses history. Custom paste now waits one task before replaying the captured insertion. Synthetic clipboard events alone did not expose this nesting.
- Insert quotes with their final citation numbers in one native edit, including repeated passages and a new quote placed before an existing one. Previously a layout-effect label correction added another edit (or attempted a nested native command), so one Ctrl+Z did not remove just the quote.
- Historical comparison: real OS paste fails on `c5e8f9b` (v0.3.9 plus a documentation-only commit), tag `v0.3.7` (`33399a4`), and `9238e95` (the undo-routing fix shipped in v0.2.4; that source commit still declares v0.2.3). The replay/fallback and quote-label mechanism originated in `0517532` (v0.1.21, Hung-Tien Huang, co-authored by Claude Opus 5). No passing historical boundary was established; these failures must not be attributed to the recent hidden-view or memoization changes.
- Extend `verify-edh.mjs --undo-only` to check real OS and dispatched image paste with completed uploads, first/repeated assistant quotes through the selection menu, and native editor references in both a new plain panel and a Sessions custom-editor tab. Check immediate undo, both redo shortcuts, earlier typing, sidebar focus, and hide/reveal. Browser guards model a paste nested inside a native command and cover repeated/reordered quotes; both fail before the fix.
- Validation: `tsc --noEmit`, 732/732 unit tests, production build, `verify-ui.mjs`, and the extended native undo suite pass (re-run independently by the main agent, which also confirmed both new-chat scenarios fail without the product fix). Sending also waits while a paste is still placing its reference. Native verification used a disposable VS Code profile, isolated T3 home and nested X display/clipboard, without provider calls. The browser undo guards pass; the full `verify-views.ts` suite still times out at “Steer with queued message” (line 876), also reproduced at v0.3.7. Native clicks wait for webview painting after reveal, and reference checks wait for the tab's focus handoff. macOS/Windows remain unverified. A fresh-context Opus regression review approved with three nits (a second manifest declaration of `t3-vscode.reconnect`, Send during the paste deferral, a test count), all fixed and re-approved.

#### v0.2.4

- Fix Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl+Y doing nothing in any session opened from Sessions. Since v0.1.23 (`501f62e`), those tabs are custom editors, and VS Code sends their undo to the editor's own empty history instead of the webview. Only chats opened with "Open New Chat in Editor Tab" (a plain panel) still undid. Editable fields now keep the shortcut from VS Code's key forwarding, so the browser's native undo runs. Reproduced and verified in real VS Code 1.143 with `verify-edh.mjs --undo-only`: one step undone per press on both surfaces, and redo works. An earlier variant that ran `execCommand` inside the keydown made `verify-views.ts` flaky (2 of 5 runs) and was replaced; the shipped version passed 3 of 3. The fresh-context regression review (Sonnet) found no code regressions and corrected this entry's origin version. On its suggestion, non-text inputs such as checkboxes are left to VS Code as before. Typecheck clean, 452/452 unit tests. Untested on macOS.

#### v0.2.0

- Add the Worktree control immediately after permissions inside the message box. Select root, a new checkout, an existing checkout/branch or a pull request; use existing theme tokens, controls and typography.

#### v0.1.23 — same-version rebuild

Typed composer text uses the editor foreground for stronger contrast, while placeholder text retains its theme placeholder color.

#### v0.0.1

- Add message input and model/mode controls to sidebar and editor chat.

#### v0.0.4

- Add effort controls, permission choices and editor/assistant reference chips.

#### v0.0.5

- Use the approved compact input with plain selectors below it.

#### v0.0.6

- Keep Stop, Send and supported options accessible at narrow widths.

#### v0.0.8

- Add a paperclip button and compact removable attachment previews.

#### v0.0.9

- Dock the composer below the latest right column and allow it to expand across both columns without replacing its input or losing the draft.

#### v0.1.10

- Return the composer below the single-column transcript and remove the column expansion control.

#### v0.1.13

- Keep grouped formatting tools permanently above the input, with model/effort/mode selectors inside its bottom left.
- Keep Send fixed at the bottom right, place the existing Stop immediately left, and put keyboard hints beside those buttons.
- Wrap tool groups at narrow widths with the selected-state List assist toggle at the far right of the last toolbar row.

#### v0.1.21

- Keep native undo and redo working across programmatic edits. Pasting an image, inserting a quote, editing a quote's comment, picking a suggestion and adding an editor reference all replaced the whole message box, which destroyed its history; each is now replayed as a single edit the browser can undo.

#### v0.1.22

- Require Ctrl/Cmd+click to open a reference in the message box, and show a pointer cursor while that modifier is held. A plain click only places the caret, so a path can be edited by hand to reach a file the suggestion list cannot offer, such as a gitignored one. Previously any click jumped away, and v0.1.20 extended that to paths chosen from the `@` menu, which made it harder rather than easier.

### Markdown composer tools

#### v0.1.13

- Add a permanent, separated toolbar for emphasis (including underline), code/quotes, links/attachments, lists and indentation.
- Continue ordered, bulleted and task lists with Shift+Enter, and use Tab or Shift+Tab to indent or outdent editing contexts.
- Keep Enter send/queue, Ctrl/Cmd+Enter steer, IME input, autocomplete, image paste and native undo behavior intact.
- Keep links and backticks editable as text and preserve the List assist preference within each editor view.
- Wrap selected text with quotes, brackets, backticks and dollar signs; keep colon and semicolon as ordinary punctuation.
- Repair ordered-list numbering after structural edits, retaining list starts and nested sequences while excluding paste, fenced code and display math.
- Make immediate Undo reverse numbering repair while keeping the new line and cursor, without immediately reapplying the repair.

#### v0.1.21

- Restore undo and redo after an insertion. See [Compact composer](#compact-composer) for the mechanism.

### Context window meter

#### Unreleased — use T3's own context-window derivation

- Derive the meter through `client-runtime/state/context-window` instead of the local re-derivation,
  adopting the module T3 Code 0.1.9 ships.
- Two cases the local version silently showed no meter for now work: a provider that reports the
  window on the provider thread rather than per turn, and a forked conversation, which inherits the
  usage of the run it forked from until it records a turn of its own. A thread's own turn still
  outranks inherited usage.
- The meter's own shape, thresholds and formatting are unchanged, so the ring still appears only for
  usage the provider actually sized.
- Validation: the existing 8 tests still pass unchanged; 3 added for provider-thread usage,
  fork inheritance and a thread's own turn taking precedence.


#### v0.2.2

- Add a small ring + percent to the composer's formatting toolbar, immediately left of "List assist". It reads the active thread's latest provider turn with a known context ceiling (`OrchestrationV2ProviderTurnTokenUsage`, extension docs/mockups/context-meter-options.md) and is hidden entirely until that usage is known, so a new thread or a provider that never reports it reserves no space. The ring and percent follow the existing warning/error theme colors at 55%/85% usage; the title tooltip gives exact tokens, percent and cached tokens.
- An independent regression-review agent checked the implementation and found one bug: rounding to the nearest thousand could itself reach `1000k` (e.g. 999,999 tokens) instead of rolling into the millions format; fixed by checking the rounded thousands value before choosing the `k`/`M` branch, with added test coverage around the 999.5k–999.999k boundary. No other issues were found in the band thresholds, percent rounding/clamping, tie-break ordering, prop wiring from `hostState.ts` through to `ContextMeter.tsx`, or the CSS layout/coloring.

### Slash commands and file suggestions

#### v0.3.27 — arrow keys between the filters, and projects of other machines (fork features)

- With the `@` menu open, Left and Right go from filter to filter and Up and Down through the list, as in T3 Code. The cursor stays where it is. Without the row of filters the keys move the cursor as before.
- The list also offers the projects of other connected machines, with the machine's name. A chosen one is the same chip as a folder of another machine: machine and path, nothing is copied.
- Validation: `mentionFilter.test.ts`, `composerSuggestions.test.ts`, `verify-fork-mentions.mjs`.

#### v0.3.26 — filters and files of other machines in the `@` menu (fork features)

- A row above the `@` list narrows it: **All**, **Files** and **Sessions**. Only kinds the list really has are shown; Sessions are this chat's side chats, as the list never had other conversations, projects or models. `@:`, `@:file` and `@:session` do the same by typing, with the parser of T3 Code. The filter lives only in the text, so choosing in the row is one native undo step and there is no other state to keep.
- At the right end of the row, or with `@:file{machine}`, the list searches the same project on another connected machine. It is the same project when both have the same repository; without a repository no other machine has it. Machines that are not connected are gray.
- The chosen file is a chip with its name and its machine: an `environment` context record with `file`, written as T3 Code writes it, so a message reads the same in both. The host takes the copy when the message is sent, over this computer's own connection to that machine and only with a pairing that may read files, and uploads it to the chat's machine as an ordinary attachment. The chat's machine never gets access to the other one.
- A folder, an empty file and one over the attachment limit go as machine and path only, which the chip says before. When the machine is not connected or the file cannot be read, nothing is sent and the message stays.
- Offered from T3 Code fork 0.1.18-rev.3 on: an older server drops the machine and the path without an error.
- The host refuses such a search where the message could not carry the file, whatever the page asks. A closed menu searches nothing, and turning fork features off or on asks again, so no found
  file stays that Send would refuse.
- A waiting message keeps the copy it was sent with, also after an edit. T3 Code takes a new one then.

#### v0.3.14 — upstream slash detection

- Slash detection is T3 Code 0.1.10's (`16ff4b45ee`, `f41e8b3c10`): `/model` is an ordinary command
  match for the local /model action, `/model <text>` no longer keeps the menu open (Enter sends the
  text), and Windows-style paths stay out of the menu.

#### Unreleased — suggested next prompt

- Offer the server's predicted next prompt above an empty composer, matching T3 Code 0.1.8. Clicking
  it fills the composer; it can also be dismissed.
- Shown only over an empty composer with no attachments: a draft is the user's own intent and must
  not be replaced. Dismissal is per run, so a later suggestion still appears.
- Applied through the composer's native insertion path, so using a suggestion stays a single
  Ctrl+Z step like every other insertion.
- The subscription fails softly. `orchestration.subscribePromptSuggestion` arrived in T3 Code 0.1.8
  and no capability advertises it, while this extension still supports servers from 0.1.5, so a
  server that does not serve it simply offers no suggestions rather than reporting an error or
  failing to open the conversation.
- Validation: `scripts/verify-ui.mjs` covers the chip appearing, being withheld over a draft,
  filling the composer, and undoing in one step. `scripts/verify-composer-undo.ts` also passes, via
  `scripts/verify-views.ts`, which drives it; running that module's file directly does nothing,
  since it exports a function and has no entry point of its own.


#### v0.3.7

- Refresh stale provider workspace catalogs before offering workspace skills and commands, using T3’s freshness rules.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

#### v0.2.0

- Search the selected project’s available checkouts. Same-checkout references stay relative; other checkouts use the absolute source path and an unambiguous file URI.

#### v0.0.6

- Show provider commands and skills for `/`, and workspace file/thread suggestions for `@`.
- Support keyboard selection and provider-specific model/usage command actions.

#### v0.1.20

- Insert a chosen `@` path as the same plain `@path` token the editor uses, with a removable chip, instead of a Markdown link with no reference behind it.
- Open the chosen file from its draft token, its chip or the sent message. Directories reveal in the Explorer; see [Native file links](#native-file-links).

#### v0.1.22

- Open a draft token with Ctrl/Cmd+click rather than a plain click, so a chosen path can be retyped by hand to reach a file the suggestions cannot offer. The chip and the sent message are unchanged. See [Compact composer](#compact-composer).
- Label the token with the workspace-relative path, so files that share a name stay distinguishable.

The archived [read-only file-reference investigation](archive/file-reference-investigation.md) explains directory-search limits as they stood in v0.1.16 and a proposed Tab/Enter split; those proposals are not implemented, and the cited line numbers may have drifted since.

### Queue and steer

#### v0.3.26 — editing a waiting message keeps it back; send several together (fork features)

- As in T3 Code: while a waiting message is edited, its server keeps it back (`queued-run.hold-for-edit`, capability `queuedRunEditHold`), and the user's own messages after it. Agents'
  messages go on. A row says "Being edited" when another window has it open, with "Stop editing", or "Waits for the edit above". Save, Cancel, another edit, leaving the chat and closing
  the tab let it go. After a crash "Stop editing" does. A save does not overwrite what another window wrote meanwhile; it says so.
- "Send all" sends the waiting messages as one (`queue.send-together`, capability `queueSendTogether`); with messages of the user and of agents, an arrow has "Send mine" and "Send agents'".
  A person or an agent stands beside each row's grip. With an older server the queue is what it was (`queueFor`).
- Trap: the state shows a hold a moment after it began or ended here. `seen` and `ended` in `ConversationActivity` bridge that, so the row never reads as someone else's edit.
- Trap: `OPEN` in `stops.tsx` lists what is open over the page, for which Escape does not stop the agent. The queue and drafts lists are parts of the page, so their headings are named
  there; a new list needs the same.
- Trap: the text can change until the server holds it back. The editor opens with the text of that moment, and a save names the version of exactly this text (`writtenAt`), never the
  newest one the host knows.
- Trap: the host remembers which page holds which message, because a closed tab cannot say it itself any more.
- Validation: `conversationActivity.test.ts`, `verify-fork-queue.mjs`.

#### v0.3.27 — send and close the tab

- **Alt+Enter** in an editor tab sends the message, or queues it while an agent works, and closes that tab once the server has it. With fork features on it is also in the menu right of Send. The session goes on and stays in Sessions. T3 Code's `composer.sendAndCloseTab` is the same key and the same words.
- Only the tab it was pressed in closes. A message that was not sent keeps its tab, and so does a box that got something new during the send. The empty box is saved before the tab goes, so the sent text does not come back when the session is opened again.
- The side bar chat has no tab: no row there, and the key does nothing, as before. At a reference Alt+Enter still opens the reference, as before; right behind one, a space or the menu sends. T3 Code has no such key for references, so there it always sends.
- Found by its check, and older than it: a letter typed over the whole message could be lost. VS Code hears Ctrl+A too and answers with a Select All of its own; a letter typed before that arrives was marked, and the next one took its place. The message box selects everything itself, so the key stops there now (`key` in `MessageField.ts`), as it already did outside text fields (`nativeMenu.ts`). A plain Chromium does not show the fault; the check in VS Code types without a pause for it.
- Validation: `sendShortcut.test.ts`, `verify-fork-drafts.mjs`, and `verify-edh.mjs --answers-only` closes a real tab.

#### v0.3.27 — unsent text on the person's other computers (fork features)

- What is typed and not sent goes to the session's server about a second after the last key, with files and references, and into the message box of the person's other computers. T3 Code's app does the same with the same text. Only a server that says `unsentText` gets it; with an older one, in a chat without a first message and for a queued message that is being edited nothing changes.
- It never replaces what was typed here. An empty box, or one that is still as it was when both sides last agreed, is filled. Any other one shows "Other unsent text from another computer" with **Use both**, **Use the other** (the text of this box goes to the session's drafts, without a time) and **Keep mine**. A click on the line shows the other text, to read before choosing.
- **Use both** puts the other text below the one here; what both start with stays once. A picture or file in both stays one, also when it was put in on each computer by itself: a picture with the same bytes, any other file with the same bytes and name. A message replies to one message only, so a second reply becomes a quote of it. More files than one message may have are refused, and nothing changes. It is one undo step, and the text that came of it is new to all computers, so it is saved like something typed here. The rules are the vendored `joinUnsentTexts`, the same as in T3 Code. It does not see labels by their names but by what they stand for (`joinByMeaning`), and what it leaves out is only the beginning that both have.
- **Which text does the box have?** A save never names a revision. It names the download it shows (`taken`, the id from `takeUnsent`), and the extension knows the revision, the box and the files of that one. A save without a matching download is something typed here, so a text that nobody has seen is asked about and not written over.
- A text that was sent or deleted leaves the other boxes too, and does not come back: not after a send during a save, not from an offline computer, not after a reload.
- **Where the common state is kept.** What a box last had in common with the server (`unsent` in its record in `ComposerDraftStore`: revision and the name of the content) is written in the same write as the text. An empty record that still names a content is a deletion the server has not heard of. It is kept, and sent on the next connection even when no tab opens that session. A separate store for this would tell another story than the text after a crash.
- **Several boxes on one computer.** Each tab has a text of its own, so each box writes as `<computer>.<record>`. While the text of one box is with the server, the other boxes of the same computer neither take it nor write over it. Once it is sent or deleted, the next box with a text of its own takes the place. The app has one box for each session and needs no such rule. Left over: a closed tab keeps the place with its text until it opens again or another computer empties it.
- A pasted key that waits for its place, a key in the message and a file still being prepared keep the whole text on this computer. **The check reads the finished message**, right before it would leave: the text in the box shows only labels, so a key in the comment on a quote, in what was selected in an editor or in a file's name would get past a check of the text. The rule is `holdsKey` of T3 Code, the same in both. Drafts and messages for a time have no such check: they leave by a click.
- **Turned off is off at once.** Whether the session may keep unsent text is asked again right before each save, also for the last one of a tab that closes. The text stays in its box.
- **Same label, same thing?** Two messages know nothing of each other's labels: every comment that comes back from the server is number 0 of its message, and two files `index.ts` have one label. `besideDraft` (`src/shared/joinContexts.ts`) runs before anything joins two messages, also for a draft that is edited again and a message that is taken back. The same file with the same selected text gets the name it has here, as nothing about it can be changed in the message. Anything else gets a name of its own: a new id, or for a file more of its path, or a number. A quote never shares its id, also when words and comment are the same: a comment is changed on one of them.
- **Two texts of the same lines in one message.** A sent link says the file and the lines, not which text was selected. Where one link would stand for two of them, the second gets a number in its name, `[@index.ts (2):1](file:///…/index.ts#L1)`, in the text and above its text below the message. So no link has two meanings, the agent can tell them apart, and any version that reads such messages reads this one. Counting which label belongs to which text would go wrong as soon as someone deletes one.
- **What comes in waits while a field over the box is open** (`src/webview/openFields.ts`): the window of a description, a comment or a list number, or words edited in a label. Another text would take away the label that the words are for. This also holds for a download on its way, a message that is taken back and a reference from the editor. The window remembers its label and not a place in the text, and **Save** closes it only when the words are written.
- **Keep mine** is for the text the line shows. It is off until that text can be read, and a newer one that comes in between is asked about instead of being replaced. A text that could not be fetched is tried again.
- What the box does not take is given back (`dropUnsent`), so its files do not stay in memory. The same when its tab or VS Code closes.
- A file goes over once. `files` in the record holds the server's name for it and a print of its bytes, because an edited picture can keep its size. A file of another machine (a path) is only named, not copied; it is copied when the message is sent.
- **Undo is protected.** The page, not the extension, puts the text into the box, because only the page knows whether the box is still the same. That is one undo step without taking the cursor (`"borrow-focus"`), and the typing from before stays below it. A removal from elsewhere is no step, like a send here: undo must not bring back a message that is already out. `verify-composer-undo.ts` and the native gate check both.
- Validation: `unsentSync.test.ts` and `src/shared/unsentText.test.ts` (the rules), `src/host/unsentText.test.ts` (through the host and its records), `verify-fork-unsent.mjs`.

#### v0.3.26 — keep a message as a draft, or send it at a set time (fork features)

- As in T3 Code: the arrow beside Send has "Save as draft" and "Send at a time…", and the drafts of a session stand in a list above the message box, each with Send now, Edit, Set a time
  and Remove. They live on the server (capability `sessionDrafts`), so the app and other computers show the same ones, and a time is kept with VS Code closed. Two commands do the same
  from VS Code's Command Palette; a key can be bound to them. In a new chat, and with a server that keeps no drafts, none of it is there.
- Edit puts the draft below what is written, as one undo step, and takes its time first, so it cannot go out while it is edited. It leaves the list only once the box holds it. When it
  cannot be opened, it gets its time back. The box remembers the time until the message is sent, saved or emptied: "Save as draft" shows it and gives it back.
- A draft was never sent, so its text comes back letter by letter; what Up leaves out of a sent message (`Ultrathink:`, a plan's first line) stays.
- The side bar goes to another chat only once a draft that is on its way is in the box and stored (`trackDraftOpening`). If the chat is gone all the same, the draft stays on the list with its time.
- Trap: the server hands a draft's files out as new uploads and writes the records to them, so the ids of the saved message are not the ones to look for. The uploads go back when the
  opening fails. A draft with what only T3 Code's own box can hold (terminal text, comments on a page or a diff) is not opened here; it says so and stays.
- Validation: `sessionDrafts.test.ts`, `draftTime.test.ts`, `messageHistory.test.ts`, `verify-fork-drafts.mjs`, and a draft taken back into the box in `verify-native-undo.mjs`.

#### v0.3.17 — send and open the next session

- In an idle session the opposite shortcut (Ctrl/Cmd+Enter, or Ctrl/Cmd+Shift+Enter when the send shortcut needs Ctrl/Cmd) sends and then opens the next active session in the tab's History order in the same tab, porting T3 Code's send-and-next (#49032). The order is read before sending, since the send can move the session. Past the last session it opens a new chat tab, the extension's counterpart to T3 Code opening a new thread. From a session outside the active list, or a new chat, it only sends. While an agent works the shortcut still steers.
- Validation: `src/shared/sendShortcut.test.ts` and `src/shared/sessionTree.test.ts`; `scripts/verify-views.ts` checks both the next-session switch and the new-chat tab after the last session.

#### v0.3.17 — follows the send shortcut

- The send key queues while an agent works. When the [send shortcut](#send-shortcut) already needs Ctrl/Cmd, Ctrl/Cmd+Shift+Enter steers, as in T3 Code; otherwise Ctrl/Cmd+Enter still steers. The hint beside Send names the keys for the current message.

#### v0.0.6

- Send active-run follow-ups through T3's queue/steer commands.

#### v0.0.7

- Make Enter queue and Ctrl/Cmd+Enter steer, retaining Shift+Enter for a new line.
- Fall back to queueing when the provider cannot steer.

#### v0.0.8

- Preserve uploaded attachments through both queue and steer dispatches, including image-only messages.

### Send shortcut

#### v0.3.17

- Add `t3-vscode.sendShortcut` ([issue #1](https://github.com/busFred/t3-vscode/issues/1)) with T3 Code's values: `enter` (default), `mod-enter-multiline` (Enter sends a one-line message, Ctrl/Cmd+Enter a multi-line one) and `mod-enter` (Enter inserts a new line, Ctrl/Cmd+Enter sends). It applies to every chat composer and to typed question answers, and changes apply immediately.
- Enter that inserts a new line continues Markdown lists like Shift+Enter, as one undo step. IME composition, Enter/Tab suggestion picking and Alt+Enter reference opening are unchanged. Alt+Enter away from a reference no longer sends, as in T3 Code (since v0.3.27 it sends and closes the tab).

### Queue controls and task progress

#### v0.3.26 — "To-do" and "Scheduled"

- The agent's own list is called **To-do** and the sidebar tab **Scheduled**, as both were called "Tasks".

#### v0.3.22 — messages an idle session keeps for later (fork 0.1.17-rev.4)

- The queue reads **Waiting until** and the time when the server holds its messages until then. **Send now** still sends one at once.
- Validation: `src/host/conversationActivity.test.ts`.

#### v0.3.17 — Ctrl+Enter sends the first queued message now

- Port T3 Code's Send now shortcut (#49707). The first queued message's **Send now** shows **Ctrl ↵** key caps (hidden in very narrow views with its label), and its tooltip names the shortcut.
- Ctrl+Enter is Send now when the message box is empty or focus is outside a text field, and always on macOS, where Cmd+Enter is the send modifier. Ctrl/Cmd+Shift+Enter is Send now even while typing, unless the send shortcut needs Ctrl/Cmd; then it steers the typed message, and an empty message box leaves it to the queue, as T3 Code resolves the shared chord. A queued message keeps the chord even when it cannot be sent yet, so the keys never fall through to the composer.
- Validation: `src/shared/sendShortcut.test.ts`; `scripts/verify-views.ts` checks the key caps and all three ways in, including that a typed draft stays put.

#### Unreleased — background work details

- Add a collapsible **Background** section above the composer listing what still holds a Waiting
  conversation's completion, matching T3 Code 0.1.9's background command details. The roster
  previously reported only counts, so a reader could not tell which command or monitor was running.
- Each row names the command or description, marks work the agent declared it waits on as
  **Awaited**, and starts collapsed.
- Fixes a related defect: `waitingSummary` counted background commands but never named them, so a
  thread held only by a background command read as "Waiting on subagents".
- The roster carried on each snapshot is capped at 20 entries so a long roster cannot bloat every
  push to every open view.
- Validation: `src/shared/sessionTree.test.ts` covers commands alone and mixed with other work;
  `scripts/verify-ui.mjs` asserts the summary wording, that it starts collapsed, the expanded row
  labels and the Awaited marker.


#### v0.3.7

- **Send now** starts a selected queued message when permitted, or steers the active turn when supported.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

#### v0.0.6

- Group queued follow-ups with edit, cancel, reorder and promote-to-steer controls.
- Show progress from the active run's own task plan.

#### v0.0.7

- Keep the compact queue/task layout above the composer and remove finished-run task banners.

#### v0.1.16 — source revision, installer pending

- Match the inline queued-message editor to the main composer's configurable prompt font size and line spacing, while keeping queued previews compact.
- Retain the current composer draft and queued attachments through the existing inline Save/Cancel workflow.

### Attachment presentation

#### v0.3.27 — a picture's menu, its number after `@`, and undo for its ×

- **× is an undo step.** Removing a picture (× above the text, **Remove** in its description window) or a file with a label used to drop it for good, and undo gave back a label without a picture. Now it waits aside with its upload, as cut and delete already did, so one undo brings both back and a redo takes both. In an answer to a question the same holds with fork features on. The × buttons no longer take the cursor out of the text: undo works right after the click.
- **Right-click on a small picture**, above the text or in it: **Name it here in the text** (at the cursor; marked words become the description), **Edit description…**, **Replace picture…**, **Copy picture**. What a picture cannot do now is left out, as in T3 Code: no Replace while the text does not name it, no Copy while it is prepared.
- **`@` and a number** names a picture of this message once more. Pictures come first in the `@` list and are found by number, description and file name. They come from the box itself, so they show at once and without a server.
- **A chosen picture is in the message at once** and can be described while it is made smaller, converted and uploaded. Before, the box waited for all of it. The **Replace picture…** dialog still waits, because it swaps only once the new picture is good.
- **Descriptions have T3 Code's length**, 4,000 characters instead of 200, with a count that shows near the limit. Trap: the record of a picture in a sent message still holds only 200 (the contract says so, and a server refuses more). The whole description stands in the text, which is what the agent and every client read.
- **Small pictures above the text** stand in the order of their numbers and fill their rows; more than two rows scroll. After a description is saved, the cursor stands behind its label.
- Validation: `pictureLabels.test.ts`, `verify-picture-menu.mjs`, `verify-picture-undo.mjs`.

#### v0.3.26 — cut and delete take pictures along

- A picture leaves the message with the text that is cut or deleted: one with a label when its label goes, one without when everything goes (Ctrl+A, or all of it
  marked). Undo brings it back with exactly that step, and a cut label or whole text pasted into the same message brings it along. Before, a picture without a
  label stayed behind an empty message, and undo judged by the labels alone. Three settings, as in T3 Code: `t3-vscode.cutTakesPictures`,
  `t3-vscode.cutTakesNamedPictures`, `t3-vscode.cutTakesUnnamedPictures`, all on. They are flat names: VS Code cannot have a setting that is also a prefix.
- The rule: each picture that joins or leaves is written into the undo step of its edit (`DraftPictureMove` of T3 Code; `pictures` in `fieldHistory.ts` for an
  answer). Undo and redo do what their step says and never look at labels or settings. So a picture leaves only with the step that brought it, and undoing a label
  that a picture was given later keeps the picture. Files that are not pictures still go by their label.
- An answer keeps its own steps, and a picture remembers the answer it belongs to. One that is still being read when it is taken waits for the undo.
- The undo of a message now outlives its box: closed and opened again, as after a look at another chat, it goes on (the last ten drafts, while the page lives).
- Traps: in an answer the picture moves after React heard of the text, or the field is drawn with its old text again. A new way for a picture to come or go needs
  its move in the same step: pass `edit` to `updateDraft`, or answer `pictures` of `MessageField`. A picture's description closes with its label, or the undo would
  open it again and take the keyboard.
- Validation: `scripts/verify-picture-undo.mjs`, and the part "pictures leave with the text" of the undo gate.

#### v0.3.25 — sent pictures in one row (fork features)

- Every picture of the user has one size, also one alone, and many scroll sideways. The agent's pictures keep theirs.
- Validation: `verify-fork-media.mjs`.

#### v0.3.24 — short labels for pictures

- The rule: text the user typed or marked never changes and never goes. Only a label that matches a picture of the draft is a
  label. `given` records which words are the user's, so no text is guessed to be ours. `draftModel.test.ts`
  compares the whole text after random edits, pastes, cuts, undo, removal and sending with a small model written from the rules.
- Text that comes in from outside a view (an editor reference, Add to main chat) sets `outsideCursor`, and only that starts
  `keepCursor`. A new way in is protected as soon as it sets it. Add to main chat was not; the undo gate holds VS Code's own
  focus call back to prove it, and counts a part without a result as failed.
- Every draft that comes into the box from elsewhere (Rewind, a chat moved to another tab, a saved draft) goes through
  `asShown` in `composerDrafts.ts`, so no picture's link gets in.
- `references.ts` has the one list of everything in a draft that works only whole. Marked text with any of it stays as it is.
- Owner's decision (2026-12-26): a label is plain characters on the clipboard. Copy, cut and paste are the browser's own unless
  a quote, a reply or a file is in the selection, and even then labels are only text. Carrying pictures along, as versions up to
  0.3.23 did, needed rules for every mix of pictures, words and marked text, and kept losing words in rare cases. **Copy
  image** in the preview takes the picture. What older versions put on the clipboard is read without its pictures.
- The message box holds `[Image 1: words]`; `pictureLabels.ts` makes the link from it when the message is sent or copied.
  A label is the picture's as long as the picture once had these words, so undo and redo need no rewriting of the text.
  Any other words are the user's own text, and the picture stays in the strip.
- A draft never gives a number out twice, because an undo can bring a label back. `toSentMessage` numbers anew from 1 in the
  order of the text. The number is part of the context id (`image_1_…`), so it needs no new field on the wire and the agent
  reads it too. Pictures from other clients are numbered in order.
- A picture that is removed or was not kept leaves the user's words as text. Only its file's name goes with it.
- A picture that another one was pasted over is set aside, not deleted: it returns with its label on undo and is never sent.
- The colors are a layer behind the text field (`ComposerMarks.tsx`) that repeats the text and shows only backgrounds. The
  field stays the browser's own, so native undo is untouched. The letters themselves cannot get a color this way.
  `verify-picture-labels.mjs` compares both at six zooms and font sizes; they differ by at most one screen pixel.
- Only pictures have short labels. Files, quotes, replies and side chats keep their links in the message box.
- Search keeps a field for each description of a picture (`attachment-label:…`). The results call them "attachment", and only the
  description inside a picture's label is highlighted, not other buttons.
- Reviewed by GPT-6.3 Astra in several rounds, with each finding fixed; signed off at `388b91a`. The two search fixes came after.
- Validation: `pictureLabels.test.ts`, `draftModel.test.ts`, `verify-picture-labels.mjs`, `verify-composer-clipboard.ts`,
  `verify-session-find.ts`, `verify-ui.mjs`, `verify-views.ts` and the native undo gate.

#### Unreleased — VSIX rebuilt at 0.3.11 (UI round and performance)

- `target-installer/t3-vscode-0.3.11.vsix`, 45 files, 3.71 MB, sha256
  `c51079c4514ddb11201d93991c64e3186b2ac6c122c98cdc8656192e1e5f48b9`, packaged at `dbd4e29`. The
  extension source is unchanged from `88cf0be` (an earlier archive of it had sha256 `937b0e71…`);
  `dbd4e29` fixed only test scripts. A fresh review of those test changes found nothing weakened,
  and the native-undo gate with the updated script passed 12/12 in two further runs. The
  `verify-views.ts` queue race and the `verify-worktrees.mjs` drift are fixed: both suites now run
  to completion and pass. Built, **not published**; the manifest stays at 0.3.11 at the
  owner's direction. The earlier unpublished build is kept as `t3-vscode-0.3.11-bff66da.vsix`.
- Fresh-context regression review of `bff66da..b32bac9`: one blocking finding (a value reply through
  the shared action runner replaced the view's state, blanking it after Save image and Copy link)
  and eight smaller ones, all resolved in `03cb1d5`/`88cf0be`. A second fresh review of the fixes
  found no blocking items; its one remaining weakness (order named by revision) was closed in
  `88cf0be` with a test.
- Validation on the packaged source: typecheck clean; 793/793 unit tests; `verify-ui.mjs` passes;
  native-undo gate 12/12 in real VS Code (isolated `/tmp` home, `claude-haiku-5-5`). One earlier
  gate run on the same source failed a single focus-return check (new chat panel, repeated quote,
  composer focus after the sidebar) while its undo/redo steps passed; the rerun passed 12/12.
  `verify-views.ts` passes up to its known-unstable queue section; `verify-worktrees.mjs` still
  expects a repository heading the list no longer renders.

#### Unreleased — VSIX built at 0.3.11

- `target-installer/t3-vscode-0.3.11.vsix`, 45 files, 3.71 MB,
  sha256 `06143a972553feec38be92bc7639a57a1dd0257b30854c4a1575fc55ed1551a1`.
  Built, **not published**; the owner kept the manifest version at 0.3.11, so this file differs from
  the published 0.3.11 and must not be released under that version without a bump.
- Packaging first failed on third-party notices: `isarray@1.0.0` ships no license file. Its declared
  MIT text is taken from its README, pinned to that name, version and license, exactly as the
  existing `fastdom`/`strictdom` entries are.
- Gates cleared: the fresh-context regression review (BLOCK resolved, see above) and
  `verify-edh.mjs --undo-only` passing all eleven scenarios in real VS Code, whose stamp matched the
  packaged source.
- Validation at the packaged commit: typecheck clean; 792/792 unit tests; `pnpm run build` clean;
  `scripts/verify-ui.mjs` clean; `scripts/verify-views.ts` passes except its known unstable queue
  step, which predates this branch.

#### Unreleased — review fixes before packaging

- The real-VS-Code undo script now covers the send path, which `AGENTS.md` requires whenever an
  insertion path changes. It asserts the textarea's `disabled` attribute is never set across a send,
  that Ctrl+Z still reaches the webview afterwards, and that undo cannot resurrect a sent message.
  The browser harnesses already covered the failure path; only real VS Code shows key routing.
- **Data loss fixed:** the send captured the message text and its references *before* the upload
  wait, which this branch widened from one round trip to 30 seconds. An editor reference added from
  outside the composer during that window was written to the draft, left out of the sent message,
  and then wiped by the draft clear. The whole draft is re-read after the wait.
- A reference chip can no longer be removed mid-send, which would have sent a message still carrying
  its marker.
- A streaming reply no longer flashes the previous paragraph when a long tail block splits: the
  throttled text resets when throttling begins rather than carrying the old block forward.
- Loopback detection accepts IPv4-mapped IPv6 spellings (`::ffff:127.0.0.1`).
- The packaging gate now hashes `vendor/` as well as `src/`. The composer's insertion paths run
  through vendored modules, so a resync could previously move undo behaviour without invalidating
  the stamp — a live blind spot on this branch, which is a vendor resync.
- Gate result: `verify-edh.mjs --undo-only` passes all eleven scenarios in real VS Code on an
  invisible Xvfb display, and records the stamp.

#### Unreleased — a send no longer costs the composer's undo history

- A message in flight now holds the composer **read-only** instead of disabled. Toggling a
  textarea's `disabled` attribute clears its native undo stack, so a send that then failed silently
  cost the user every undo step behind their text. `readOnly` blocks typing the same way while
  leaving that stack and the caret intact, so a failed send is now fully recoverable.
- This was a pre-existing defect — the released v0.3.11 behaves the same way — that the
  send-while-uploading change made easier to reach, since a send can now be started during an upload
  and fail afterwards.
- A successful send still clears the draft without that clear becoming an undoable edit: programmatic
  draft writes skip the native replay while the field is read-only, exactly as they did while it was
  disabled. Typing during a send stays blocked, so clearing cannot discard text written meanwhile.
- The wait for in-flight uploads is now bounded at 30 seconds. The composer is held while a send
  waits, so a stalled upload previously had no escape hatch; the send now hands the composer back
  and says to try again. The uploads continue regardless, so a later send still uses them.
- The suggested-prompt control gained an accessible name of its own (`Use suggested prompt: …`); its
  name previously came from the suggestion text, which told a screen reader nothing about the action.
- Validation: `scripts/verify-composer-undo.ts` gains scenarios for using a suggested prompt (exactly
  one undo step, redoing cleanly), a failed send leaving earlier typing undoable, and a successful
  send neither resurrecting the sent message on undo nor clearing the stack. A MutationObserver
  guards the mechanism itself: the textarea's `disabled` attribute must never be set during a send,
  since that attribute toggle is what clears the stack. All run through `scripts/verify-views.ts`,
  which passes end to end.
- Not covered here: the real-VS-Code gate (`scripts/verify-native-undo.mjs` via
  `verify-edh.mjs --undo-only`) needs a display and a real clipboard, so it must still be run on a
  desktop session before any VSIX. It does not depend on the `disabled` attribute, so this change
  does not alter what it exercises.

#### Unreleased — send while attachments upload

- Send is available while an attachment is still uploading, matching T3 Code 0.1.9. The send waits
  the outstanding uploads out and then dispatches with their ids, rather than the button refusing
  the click until every upload finishes.
- An upload that fails blocks that send instead of quietly dropping the file: the composer keeps the
  message and its attachments and reports the failure, so nothing is lost.
- Validation: `scripts/verify-ui.mjs` holds an upload open for 1.5s, asserts Send stays enabled,
  asserts no `sendMessage` is dispatched while the upload is in flight, then asserts the eventual
  request carries the attachment id and clears the draft. The paste-undo checks in the same script
  and `scripts/verify-composer-undo.ts` (through `scripts/verify-views.ts`) still pass.

Ctrl/Cmd+click (or Alt+Enter) on an inline image reference opens an image-caption editor with Preview, Save and Cancel. Saving changes only that reference label, preserves attachment identity and uses the composer’s native undo history; thumbnail previews remain available.

#### v0.0.1

- Display attachment names from persisted user messages.

#### v0.0.8

- Replace image-name placeholders with authenticated thumbnails in sent messages.
- Show removable draft thumbnails with upload status and expanded image previews.

#### v0.0.9

- Open floating image previews from the thumbnail itself or its inline message reference.
- Display message-owned image references in place while retaining the attached-image thumbnail strip.

#### v0.1.13

- Restore local thumbnail previews and file bytes after closing or restarting, reuploading saved bytes when needed without mixing concurrent drafts.

#### v0.1.21

- Show everything attached to a draft as one uniform chip in a single wrapping row — images, files, quotes and file references — instead of an image preview card four times the height of a quote pill. Hovering or keyboard-focusing an image chip enlarges it; clicking still opens the full preview.
- Collapse each attached file reference of a sent message into one row showing its path and a summary, expanding to the snapshot. The payload previously rendered at the same weight as the prose, so a message with two references looked several times longer than what was typed. A block is hidden only when the real send formatter reproduces it byte for byte, so nothing the user wrote can be swallowed.

### Clipboard paste and file picker

#### v0.3.21 — pasted API keys (T3 0.1.17)

- When the conversation's server keeps pasted keys in files (T3 Code 0.1.17's `secrets.storePasted`,
  advertised as `pastedSecretFiles`), pasting text holding recognized API keys (one per line, alone
  or as `NAME=value`; T3's own detector, which skips public `VITE_*`-style names) keeps those lines
  out of the draft and shows each key as a chip. The other lines are pasted as usual. Older servers
  paste everything as text, and **Ctrl+Shift+V** (**Cmd+Shift+V** on macOS) skips detection.
- A chip shows the key's last four characters (with a reveal toggle), renames it, warns about a
  duplicate name (**Replace existing**), removes it, or pastes it as is after a confirmation.
  **Secure key** / **Secure all (n)** stores each key in a private file on the machine that runs
  the chat (the chat's own machine, or a new chat's chosen machine) and appends T3's reference,
  `NAME (saved in `…`; read it inside commands and never print it)`, to the draft. Sending is
  blocked while keys wait ("Secure or remove pending keys before sending.").
- Native undo: pending keys live outside the draft and its undo history. The rest of a paste, the
  appended references, a plain paste and **Replace existing** are each one native textarea edit;
  a key-only paste over a caret makes no edit at all.
- Review fix: pending keys belong to the exact chat as well as the draft. The sidebar chat view hosts
  several chats in one document and two unsent chats share the draft key "new", so a key pasted in one
  could be revealed or secured from the other; a chat switch now discards pending keys, and a save in
  flight never inserts its reference into another chat (`src/webview/pendingKeys.test.ts`).
- A single key pasted on its own while the agent's secret request is open fills that request's
  empty field instead, as in T3; the user still chooses **Save**. This works on servers without
  `pastedSecretFiles` too, since secret requests predate it.
- Review fix: a new chat's stand-in id for key files is dropped when its tab closes and when its first
  message makes it a conversation, so it no longer outlives the tab or is shared by later new chats.
- T3 0.1.17's "resize image attachments" setting is not added: the extension already uploads images
  at their original size, which is that setting's off state.
- VS Code delivers paste through `execCommand('paste')`, which rejects a nested `insertText`, so
  the rest of a key paste lands just after that command returns, as image paste does. Real VS Code
  caught this (the edit had missed the undo history); the browser check now models the nesting.
- Validation: `src/shared/pastedKeys.test.ts` (paste split, duplicates, renames, references),
  `src/host/hostState.test.ts` (capability gate and which id files a new chat's keys) and a new
  key-paste, nested key-paste and secret-request fill scenarios in `scripts/verify-composer-undo.ts`.
  In real VS Code against a server built from the fork's 0.1.17 sync branch (`verify-edh.mjs
  --t3-017-only`), an OS-clipboard paste became a chip, **Secure key** wrote the key to the referenced
  server file, and each edit undid and redid in one step.

#### v0.3.17 — too-large files become their local path in Full access

- Port T3 Code #49745. In Full access, a file chosen with the paperclip that exceeds T3's upload limit (the image limit for images, the file limit otherwise) is inserted at the cursor as a local file link, `[name](/path)`, instead of failing. T3 Code applies the same rule to its own file intake.
- Only where the path means the same file to the agent: the conversation (or new chat) must be on this computer's server, Full access must be selected and not denied by a managed policy. Elsewhere the file is refused as before. Pasted and dropped files carry no local path in a webview, so they keep the limit.
- The links and any ordinary attachments from the same pick land in one native edit, so one undo removes them and earlier typing stays undoable (`scripts/verify-composer-undo.ts`).
- Validation: `src/shared/attachmentReferences.test.ts` (limits, the Full-access rule and link insertion) and `src/host/hostStateRemote.test.ts` (local versus remote target); the picker's dialog itself runs only in real VS Code.

#### v0.0.8

- Attach pasted clipboard images, dropped files and files chosen through VS Code's local file picker.
- Upload bytes through T3's signed upload API and retain per-chat ownership through handoff and closure.
- Prevent attachment cleanup from racing an outgoing message dispatch.

#### v0.0.9

- Insert stable image/file references at the cursor for paste, drop and file-picker attachments.
- Send structured attachment context so the provider receives the image position within the paragraph.
- Remove an attachment’s references when removing its draft thumbnail.
- Keep existing references intact when a new attachment is inserted from a caret or selection inside a reference.

#### v0.1.13

- Retain host-owned uploads after tab closure and merge their completion only into still-present draft slots.

#### v0.1.16 — local preview

- Use selected prose as the first pasted image's description, normalizing it to a valid inline label while retaining filenames for an empty selection and later images.
- Preserve whole existing references, cursor placement, upload ownership and the description delivered to the provider; file picking and drag/drop retain their existing behavior.

#### v0.1.20

- Restore the caret in the same update that inserts a reference, rather than a frame later. Typing or moving the cursor in that frame was previously undone, so text typed immediately after a paste landed back at the insertion point. Pasted images, `@` menu picks and the attachment picker share one path.

#### v0.2.4

- Fix: a file chosen through the attachment picker lands while the textarea is still disabled, so its reference used to replay as a plain draft write that discarded the textarea's native undo history back to the typing before it; the insertion is now deferred until the textarea re-enables and replayed with focus, matching paste and drop. Investigated and ruled out, with reproduction attempts in both the deterministic browser harness and real VS Code (including typing during a real streaming turn), a separately reported regression where Ctrl+Z stopped undoing plain typed text in v0.2.3. Those attempts used new-chat panels, which still worked; the real cause was session custom-editor tabs, fixed under [Compact composer](#compact-composer). Added `scripts/verify-composer-undo.ts` (wired into `verify-views.ts`) covering plain-typing undo, a picked-file reference, a quoted citation, and an unrelated host-state snapshot arriving mid-typing.
- The picked-file insertion now waits for the commit that re-enables the textarea, then replays one frame later. The first version used a single frame from the picker callback, which could fire before re-enable; the review caught the race, and an in-effect replay was rejected because React resets the controlled textarea inside its effect flush. Files picked while the composer unmounts (a thread switch) still land in the draft they were picked for, and Send stays disabled until they are placed. `verify-composer-undo.ts` runs in `verify-views.ts`; it now waits for its fixture restore to land, and the full suite passed 6 of 6 runs (it had failed or flaked 6 of 7 before). The fresh-context reviewer signed off on the final changes with no blocking findings; typecheck clean, 450/450 unit tests.

#### v0.3.2

- Fix: copying or cutting composer text that contains image references put only `t3-context` markdown on the clipboard, so the images were lost when pasted into another tab or app. The copy now carries readable plain text (references become their labels), HTML with images embedded as data URLs, and, for a lone image, a PNG. Another tab's composer recognises its own payload, validates it like a draft transfer and re-uploads each image with a fresh id at the caret; a cut pasted into the same tab reuses its attachment. Non-image files cross tabs only as their names, since the renderer holds no bytes for them.

## Message rendering

### Dense transcript spacing

#### v0.1.13

- Reduce message gaps to 8px, author gaps to 4px and paragraph gaps to 6px without changing font sizes or line height.
- Place user Copy beside its bubble, assistant Copy beside each visible message, and supported Fork at the settled run’s end.
- Display an assistant author once per run, keeping every assistant message visible between compact activity groups.
- Retain internal code, math, image and interactive-visual spacing.

#### v0.1.22

- Move each message’s Copy into its footer, align assistant actions left and user actions right, and keep the supported Fork at the settled run’s end.

### Message timestamps

#### v0.3.16 — one timestamp per response run

- A run gets one timestamped footer. Intermediate assistant messages retain Copy and Reply in a compact, right-aligned action row. Legacy messages sharing a displayed second within a reply omit the repeated timestamp.

#### v0.1.23 — same-version rebuild

Native Date Format and Time Format settings use dropdowns only: seven short-date examples and two time examples (4:03:22 PM / 16:03:22). Defaults are yyyy-MM-dd and 24-hour; legacy explicit automatic settings remain readable. Changes apply live to message timestamps and date/time tooltips, including search results.

#### v0.1.22

- Show the recorded start date/time in local time beside each user/assistant message’s footer actions, with seconds and a full timezone tooltip; streaming completion does not change the timestamp.
- Place assistant icons before the timestamp and user Copy after it; show “Time unavailable” when historical data has no valid time rather than inventing one.

#### v0.1.23

- Add Automatic / 12-hour / 24-hour time format in native settings, applied live across message times, tooltips, search results, task next-run dates and usage updates. Automatic retains the webview locale default; 24-hour midnight is 00.

#### v0.3.3

- Add four Date Format choices: 05/04/2017 (`dd/MM/yyyy`), 05.04.2017 (`dd.MM.yyyy`), Apr 5, 2017 (`MMM d, yyyy`) and 5 Apr 2017 (`d MMM yyyy`). Month names stay English, like the existing `dd-MMM-yy`.
- Audit every displayed date and time against the Date Format and Time Format settings. Native VS Code surfaces (status bar meters, environment expiry) show only durations. The one webview gap, the Restore files preview's checkpoint age, now switches to the selected date after a week and shows the exact date and time in a tooltip; the navigation rail preview already used both settings. The Sessions age label no longer has a locale-default fallback: callers must pass the formatter built from both settings.
- Validation: typecheck clean; 575/575 unit tests, including all eleven formats rendered for 5 April 2017; the browser fixture's date-format checks pass (`verify-ui.mjs` again stops only at the unrelated subagent-archive step). Fresh-context Sonnet regression review against `e93e17a`: APPROVE WITH NITS. Applied: removed the dead locale fallback in `sessionActivityLabel`. Kept: the Restore preview's elapsed-time ages (pre-existing rounding).

### Streaming and progressive history

#### Unreleased — the newest message stays in view

- When many rows came at once, the chat could stop a screen or more above its newest message. The list goes to the end it estimates and, once the rows are measured, to the real one. It gave up the second step when it took the first for the reader's own scrolling: when the first was reported late, when a place came back rounded to a whole pixel, or when the taller rows came just after the report.
- Now the place where the list itself last put the reader as the end counts as the end until they scroll. Patched in `patches/@legendapp__list@3.3.5.patch`.
- It showed on a fast computer, where `verifyAnsweredQuestions` failed for it after `verifyForkStopping`.
- Validation: `verify-chat-end.mjs`, which failed every time before.

#### v0.3.21

- Open tabs share the conversation and pending requests. Streaming updates replace only changed rows, so keeping an approval or question open no longer makes every refresh rebuild a long conversation.
- The T3 VSCode log records the transcript row count for snapshots and full updates that take over 250 ms.

#### v0.3.17 — smaller payloads from T3 Code 0.1.15

- Ask T3 Code 0.1.15 servers for appended text chunks while a reply, thought or plan streams (`acceptTextDeltas`) and for trimmed bodies of settled thoughts, subagents and checkpoints (`acceptCompactItemBodies`), as T3 Code's web client does. The fields are optional, so older servers ignore them and send full events.
- A chunk that does not line up with the transcript resubscribes for a fresh snapshot while the transcript stays on screen; after two misses the thread asks for full events, like the web client's fallback. Late items from the replaced stream are dropped.
- A trimmed thought or subagent loads its full text when expanded (`getTurnItem`), as tool output already did; the subagent card shows "Loading details…" meanwhile. Saved turn diffs read checkpoints from Git, so trimmed checkpoint file lists change nothing.
- Validation: `src/host/hostState.test.ts` (a chunk extends streaming text; mismatches resubscribe, then fall back to full events). Not exercised against a live 0.1.15 server; `scripts/verify-multi-environment.ts` 14/14 against isolated 0.1.14-rev.3 servers confirms older servers accept the new fields.

#### Unreleased — fewer wasted renders while a reply streams

- A push that changes no transcript row now hands the view the **same array** it had. The decoder
  rebuilt it every time, so several whole-transcript passes re-ran, and the row renderer changed
  identity, on pushes caused by entirely different conversations.
- The provider catalogue keeps its identity too. The host rebuilds it on every push, and that
  identity feeds the contexts carrying subagent status and model names, so a fresh object
  re-rendered every subagent card for nothing.
- A streaming reply's trailing block is re-rendered at most every 120 ms once it passes 2 KB. From
  the first list, quote, indented or HTML line onwards the remainder stays one block that is
  re-parsed in full on each update — about 7 ms at 1 KB and 40–55 ms at 8 KB, growing with the
  reply. Only that block's text lags: the split rules and the block keys holding mounted media and
  diagrams are untouched, and when streaming stops the live text is returned directly, so a finished
  reply never waits on a timer.
- Validation: decoder identity is covered by a unit test (unchanged rows keep the array, a changed
  row produces a new one while untouched rows keep theirs). `scripts/verify-ui.mjs`, which includes
  the streaming row-overlap check, passes.


#### v0.0.1

- Render typed turn items in a virtualized timeline with streamed replies and progressive history loading.

#### v0.0.2

- Share one subscription for views of the same conversation while keeping their selections independent.

#### v0.0.4

- Restore citation source responses from earlier history.

#### v0.0.8

- Keep message-rail jumps and grouped activity compatible with virtualization and source citations.
- Resume following replies when the user manually scrolls back to the bottom.

#### v0.0.9

- Retain virtualized single-column history and keep completed reading pages fixed while the live right column grows.

#### v0.1.10

- Use the virtualized transcript at every editor size and remove the column reflow observers and positioning work.

#### v0.1.18 — local resize fix

- Clear temporary scroll-adjustment padding after width changes by comparing the browser-serialized CSS value, preventing persistent blank space below the last response.
- Pin the fix as a local LegendList 3.3.5 patch for both React module formats; preserve virtualization, history reading, expanded work and Latest navigation.

#### v0.1.18 — streaming row overlap fix

- Keep transcript rows from drawing over each other while replies stream; earlier responses with images, media or diagrams no longer overlap the next change card, question or response header.
- Keep Markdown element renderers stable so host updates no longer remount media into a loading placeholder that the virtualized list measured as the row's height; the local LegendList patch is unchanged.

#### v0.3.2

- Fix: scrolling up and repeatedly choosing "Load earlier messages" on a long conversation eventually showed "Reconnecting…" and lost every loaded message. Each state update (about every 32 ms while a reply streams) rebuilt the whole transcript with per-row searches over all rows, runs and threads, then posted all of it to every view, several times over. At 12,000 items that was about 1 s and 17 MB per update, enough to block the extension host until the T3 socket's ping timed out.
- Transcript rows now resolve runs, checkpoints and threads through cached lookups (about 25 ms at 12,000 items) and keep their object identity while unchanged. Each view receives the row order plus only new or changed rows (about 0.23 MB per streaming update at 12,000 items); a reloaded webview, or one missing a row, asks for the whole transcript again. Listeners of one update share each view's snapshot.
- Earlier pages loaded before a reconnect are stitched back onto the new snapshot when the windows overlap, and "Load earlier" continues from the oldest page already loaded.
- Validation (covers this entry and the unreleased image-preview and composer-clipboard entries): typecheck clean; 574/574 unit tests (new: `src/shared/transcriptWire.test.ts`, `src/shared/composerClipboard.test.ts`, `src/webview/imageZoom.test.ts`, reconnect-history and encoder tests); `pnpm build`; `scripts/verify-views.ts` 16/16 PASS including the new `verify-composer-clipboard.ts`. Not exercised in a live VS Code window or against real Word/Paint/T3 web UI paste targets. Fresh-context Opus regression review against `d3fa97f` first blocked on two findings, both fixed: encoders keyed by view id let a late reply for a re-resolved sidebar desynchronise the new webview (now keyed by webview object), and forged clipboard HTML from any web page could add hidden file/quote contexts to a prompt (now only payloads carrying the host's per-session nonce keep contexts; text is capped). Its re-review: APPROVE WITH NITS. Accepted nit: the nonce travels in the clipboard HTML, so a copy round-tripped through a hostile page could expose it for that session.

#### v0.3.8 — performance

- Building each view's state no longer re-derives the visible session list for every lookup; thread and project derivations are reused within one snapshot (about 33 ms → 3 ms at 400 sessions, now roughly linear).
- Unchanged session summaries keep their object identity across updates, and session rows are memoized, so the Sessions list re-renders only rows that changed. A snoozed row's "wakes in" label now refreshes on the list's one-minute tick rather than on every update.
- Sidebar and editor tabs that are hidden receive no state pushes; each catches up with the latest state when shown again. Tab titles no longer build a whole view state.
- Finished Markdown paragraphs and code blocks keep their rendering while a reply streams; from the first list, quote, HTML or inline display math onwards the rest renders as one block, and Markdown with references or footnotes renders whole. Activity groups, display rows and the subagent context keep identity across updates.
- Pull request polling pauses while the webview is hidden, draft-restore retries back off from 1.5 s to 30 s, and Find in session repaints at most every 200 ms.
- Validation: typecheck clean; 721/721 unit tests; `pnpm run build`; snapshot benchmark 400 sessions 33.4 → 3.1 ms. A differential Markdown check (20,025 generated cases, each rendered whole and split into blocks) gave identical HTML. A fresh-context Opus regression review against `ef9289a` returned APPROVE WITH NITS. Its finding was that falling back to one block remounted earlier media and diagrams; that is fixed by the tail-block rule, and the one-minute "wakes in" refresh was accepted. Its re-review: APPROVE. Not exercised in a live VS Code window. Local installer `target-installer/t3-vscode-0.3.7-perf.vsix` (manifest unchanged, unpublished, uninstalled).

### Markdown and media

#### v0.3.32 — the last line of even text

- The last line of a paragraph moves closer together, by no more than any other line may, rather than leave one word
  behind. Before, it was never allowed to, so one pixel too much sent a word to the next line. As in mt3 0.1.18-rev.13.
- A width that changes by less than 0.1 px sets no text again. An option's box is as wide as its own text makes it, so
  setting its lines changed the width by 1/32 px, and the text was taken apart and set once more after 0.15 s.
- Validation: `justifiedText.test.ts`, `verify-even-edges.mjs`.

#### v0.3.29 — even edges

- Longer text has even edges on both sides, as in mt3 0.1.18-rev.6: answers, the user's own messages, the background, question and option texts of a question card, plans and update pages. The setting `t3-vscode.justifiedText` is on by default. Tables, headings and code stay as they are.
- The code is mt3's (`src/webview/justifiedText`). It breaks a paragraph as a whole, writes a mark where each line ends and lets the browser fill the line. A line that cannot be filled without a gap wider than two spaces stays short. Words are divided by the US English rules of the `hyphen` package.
- Here a paragraph shows the line breaks and the double spaces it was written with, which mt3 does not do for answers. Such a paragraph stays plain, or they would be lost.
- A formula is one piece whose width is that of its parts, because it may stand on two lines before its paragraph is set.
- Trap 1: the text is cut where a line ends. Search, quotes and the native copy read across that; **Copy as Markdown** first joins it again, or what is escaped could depend on where a line ends. The hyphen is drawn by the style sheet, so nothing meets it. Trap 2: the marks of a selection and of a quote are put back by `keepRanges`, which now takes several elements. Trap 3: broadcast mode reads an option's text as one block, or an address cut by a line end would show.

#### v0.3.26 — colored code, and a table's copy button

- Code in a message, and in a quoted file, has the colors of the user's VS Code theme. A page is told the window's colors but not those of code, so the host finds the active theme by the id VS Code writes on the page, reads that theme's own file with those it includes, and adds the user's `editor.tokenColorCustomizations`.
- Where the file cannot be read, code gets the colors of Light+, Dark+ or the high contrast theme of the same kind. That is so for themes in the old TextMate format, and in a remote window for a theme that is only installed on the user's own computer. An editor also colors by meaning (a constant unlike a variable); a message has no project to ask, so there it differs.
- The highlighter is the one T3 Code uses. It is a bundle of its own with a file per language, so a chat loads it at the first block with a known language, and then only that language. An unknown language, code over 200,000 characters and a grammar that fails stay plain.
- While a reply is written, a block gets its colors once, when its closing line is there. Blocks are colored one after the other, a long one in parts, and the result is kept so that scrolling back shows it at once. The first lines of a language are the slow ones, as its rules are prepared while they are read, so parts start at one line and grow while they stay short; read whole, the first block of a reply stopped the page for about half a second.
- A block that is no longer shown ends its work at the next part, and nothing of it is kept, so the code of the next chat does not wait for a long one of the last.
- Colors split a line into pieces. Trap 1: broadcast mode looked for secrets in each piece alone and would have shown one that the colors cut in two, so a line is now read whole. Trap 2: replacing the text would drop a selection or the mark of a cited passage in it, so `keepRanges` puts both back on the same characters. Trap 3: VS Code's page style gives every `code` element the text color of its inline badges, white in the light high contrast theme, so a block's plain text was unreadable there; a block now has the editor's text color.
- A table has T3 Code's **Copy table** button with its choices: Markdown, CSV, HTML, for chat apps and PNG. Markdown and CSV go through VS Code's clipboard. That one takes only plain text, so the others go through the page's own; where the page may not write, HTML and the chat form arrive as plain text and the picture says why not.
- The copy code is T3 Code's. It expects a formula to name its source and a picture not to be a button, so the table is copied in that form first.

#### v0.3.15 — T3 Code 0.1.11 fixes

- Sent messages keep the spaces typed at the start of a line, including indented continuation lines and list content, instead of CommonMark dropping them (T3 Code 0.1.11, #38079). The spaces show but cannot be selected or copied; agent replies read as before.
- Copying only some items of a numbered list keeps their numbers (3. 4.) instead of restarting at 1 (#39150).

#### Unreleased — image context menu

- Right-clicking a transcript image or image chip offers Copy image, Save image as…, Open in editor
  and, for a workspace file, Copy path. It reuses the equation menu's look.
- The webview re-encodes the image as PNG; the host owns the save dialog and the write. It accepts
  only bounded PNG bytes and builds the file name from the label with separators stripped. An image
  with no file behind it opens from a private temp copy (`0700` folder, `0600` file).
- Validation: 2 unit tests in `src/host/imageFiles.test.ts`; `scripts/verify-ui.mjs` asserts the
  menu's items on a tool-output image chip.

#### v0.0.1

- Render Markdown, code, tables, tool output and file changes with T3-derived components.

#### v0.0.5

- Route chat file links into native VS Code editors.

#### v0.0.8

- Add sanitized raw Markdown HTML and inline images, video and audio.
- Bind local media URLs to their persisted source item through the host's asset API.

#### v0.1.13

- Render the composer’s explicit `<u>...</u>` source as sanitized underline markup.

#### v0.1.18

- Keep Markdown element renderers stable across host updates so images, video and diagrams no longer remount into loading placeholders; rendered output is unchanged.

#### v0.1.20

- Draw thematic breaks (`---`), which previously rendered as an unstyled browser default.

#### v0.1.21

- Render fenced code with a line-number gutter, an optional soft wrap and a copy button. One grid row per logical line keeps a wrapped line's single number and starts the next line below the whole wrapped block, with nothing measured; the gutter is generated content, so copying or quoting code never picks up the numbers.
- Keep each block's wrap choice while the virtualized transcript unmounts and remounts its row, and name the language in full, or Plain text for an unnamed fence.

#### v0.3.2

- The image preview (composer attachments, sent attachments and agent images) adds zoom in/out with a percentage, fit, keys `+`/`-`/`0`, Ctrl/Cmd+wheel zoom around the cursor and drag-to-pan beyond fit. Copy image (button, or Ctrl/Cmd+C with no text selected) writes `image/png` through the webview clipboard API, which VS Code's webview frame permits; other formats are converted through a canvas. Images from hosts without CORS still display but cannot be copied. Mermaid and equation previews are unchanged.

### Collapsed activity

#### Unreleased — settled rounds fold; mid-run images as chips

- Once a response has ended, the agent's working steps (thought/tool groups, running commentary and
  images it read) fold behind one `Worked for …` toggle with a step count, as in T3 Code.
- A round is split at every user message, so the reply to a steer is never folded; each segment's
  last assistant message stays visible. The live run, any segment with a running or pending step,
  and a lone step never fold. Requests, visuals, MCP apps and checkpoints stay in place.
- Folds nest: opening one shows the existing work groups, still collapsed. Open content can be
  selected and quoted; a search result or quoted source inside a fold opens it.
- Images read or returned mid-run render as attachment-style chips that open the image overlay,
  instead of full-width previews.
- Validation: 3 new unit tests in `src/shared/transcriptRows.test.ts`; `scripts/verify-ui.mjs`
  asserts tool-output images render as one chip with no inline preview.

#### Unreleased — images from MCP and OpenCode tool output

- Show image blocks a tool returned in its own output, matching T3 Code 0.1.8. They lead the tool's
  details, ahead of its inputs, because the screenshot says more than the arguments that produced it.
- Previously only `viewedImagePath`, `html_render` and MCP Apps were recognised; an arbitrary tool's
  image fell through to the plain text output block.
- The host resolves each image by its position in the output and refuses an index the item did not
  produce, so one conversation's tool result cannot address another's.
- Validation: `src/host/chatAssets.test.ts` covers resolution by position and rejection of both an
  out-of-range index and the non-image block's position; `scripts/verify-ui.mjs` asserts the image
  renders, is requested by position, and sits above the tool inputs.


#### v0.0.1

- Keep individual reasoning/tool details behind disclosures.

#### v0.0.8

- Collapse consecutive reasoning and commands into one closed activity summary.
- Keep messages, requests, checkpoints, subagent rows and rendered graphics outside command summaries.

#### v0.0.9

- Prevent long command output from shrinking its command-input block below one readable line.

#### v0.1.13

- Fold only typed reasoning/tool activity into timed groups separated by assistant messages, user steers, requests and visuals.
- Keep all assistant prose visible, including partial answers and progress updates; never infer thought status from wording.
- Update late command completion in its original group and expose individual tool status/details when expanded.
- Expand matched activity groups and command details when navigating session-search results.

### MCP Apps

#### Unreleased — tighter approval scope and clearer prompts

- A session approval is re-validated after the dialog, as the one-off confirmation already was, so a
  tool cannot run against a conversation or item that went away while the prompt was open.
- The prompt names the tool itself, not only its title: a server can give two tools the same title,
  and a session answer covers later calls to that tool with any arguments. The dialog now says so.
- HTML graphics must have focus and a real user activation before `ui/open-link`, the check MCP apps
  already passed. Without it an agent's HTML opened links on render, and VS Code only prompts for
  untrusted hosts — a trusted one would have opened silently.


#### Unreleased — allow an app for the session

- An MCP app's writing tool call can be allowed for the rest of the session, matching T3 Code 0.1.9,
  instead of confirming every action. The prompt now offers **Allow once** and
  **Allow for this session**; dismissing it still declines.
- The approval is scoped to the conversation that granted it, so allowing an app in one chat does
  not speak for another, and it is forgotten when the host is disposed — a reload starts over.
- Only tool calls are session-approvable. Sending a message as the user and saving a file keep their
  own one-off confirmation, because they act outside the app.
- Read-only tool calls are unaffected; they never required approval.
- Validation: `src/host/mcpApps.test.ts` covers repeated prompting under Allow once, silence after a
  session approval, a second conversation still asking and refusing, `ui/message` keeping its own
  confirmation, and prompting resuming once approvals are cleared.


#### v0.3.7

- Render supported MCP tool apps inline in the transcript. Tool writes, messages and file downloads ask for approval; links require a click in the app.
- If an app fails to load or initialize, show its ordinary tool output and offer **Show app** to retry.
- T3 reference: `packages/client-runtime/src/mcpApps/host.ts`.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

### Interactive HTML graphics

#### Unreleased — a page grows under the resting mouse (fork features)

- As T3 Code does it: the page itself goes to the top layer and is scaled there, up to 1144 px of its width or the window. It never loads again or lays out anew, its place in the chat stays, and it closes like a picture: Escape, moving away, a click beside it.
- Nothing outside a frame sees the pointer in it, so the extension asks for the page with `?t3-pointer`. The server then adds a script that reports the rest and is quiet once someone clicks, types or scrolls, until the pointer has left. An older server adds none. With that script Escape also works while the page has the focus, for **Open large** too.
- While a page is large, also with **Open large**, the chat stands still under it: its row is held and the list does not follow new messages. Afterwards the chat goes on at its end if it stood there, except when a wheel closed the page. A `scroll` does not close it, as the chat scrolls by itself when a message above grows.
- The list keeps the row of the page that was large or clicked into last, or what was typed there would be gone after scrolling far away and back. Only that one is kept.
- One and several columns hold a page the same way (`columnPages.ts`), so it stays, with its text, when the window gets too narrow for two.
- The list's patch sorts rows with `moveBefore`, with one column too: `insertBefore` loads a page again, and what was typed there is gone.
- With several columns the page moves together with its large frame (`.html-visual-page`, not only the `iframe`). `moveBefore` keeps an open popover open; `append` does not, so the page closes first.
- Trap: the browser scrolls to a focused button when `moveBefore` moves its row, so the list's sort threw the chat back to the held row. The list patch puts the scroll position back.
- Trap for checks: a simulated mouse does not make the chat's `:hover` true over a page that has a process of its own; a real one does. `verify-ui.mjs` therefore keeps such pages in the same process.
- Validation: `verify-large-page.mjs`; `verify-fork-media.mjs`, once also with T3 Code's own script; a real mouse on a private display for `:hover`.

#### v0.3.23 — larger on demand (fork features)

- A picture or diagram shows larger once the pointer has rested on it for 0.7 s, never above a picture's real size and only
  if that is clearly larger than in the chat. **Open large** makes a page fill the view as a popover, so its frame is not
  moved and the page keeps running.
- Validation: `verify-fork-media.mjs`.

#### v0.0.8

- Decode T3's `html_render` attachment metadata, including responsive display heights.
- Render interactive pages in a sandboxed frame with native theme updates and reload/open actions.
- Reject visualization-frame messages at the extension bridge boundary.

### Mermaid diagrams

#### v0.3.26 — a diagram's source

- **Show code** above a diagram shows its source as a code block, and **Show diagram** goes back, with T3 Code's words and place; **Copy code** and **Expand diagram** stand beside it. The choice belongs to the diagram's text, so it survives scrolling.
- Find in session counted words in the source that the page did not have, so a later hit in the same message was marked in the wrong place. The source is now in the page unseen, and going to a hit in it shows the source.

#### v0.0.8

- Render Mermaid fences with native theme colors and an expanded diagram preview.
- Load the diagram engine only when needed and defer unfinished streaming diagrams.

### Math rendering and copying

#### v0.3.27 — LaTeX algorithms

- An algorithm in LaTeX (a `pseudocode` or `algorithm` fence, or `\begin{algorithm}` without one) is drawn with a title between rules, numbered lines and bold keywords. Only while the T3 Code setting **Pseudocode** of the conversation's machine is on (`pseudocodeEnabled`): its agents are told by the same one. With an older server the setting does not exist and nothing changes. The extension has no setting of its own.
- Reading and drawing rules are T3 Code's (`pseudocode.ts`, `latexAlgorithms.ts` in `vendor/shared`). `fenceLatexAlgorithms` runs before the reading of equations, which would take the `\(` out of an algorithm. A fence without any LaTeX command stays a code block, and so does an algorithm that is still being written.
- **Show code** and back, as for a diagram. The number stays while the code is shown. A selection over an algorithm copies its LaTeX; one inside it copies its words, a line for each row, with formulas as `\(…\)`. Search counts what the source says, and a hit shows the source.
- **Size.** The reader is a bundle of its own (`dist/pseudocode.js`, 25 KB), loaded at the first algorithm. The page hands it KaTeX. Trap: `katex` in `package.json` (for the stylesheet) and the one `rehype-katex` brings are two versions, and importing the first put a second KaTeX of 280 KB into `webview.js`; `vite.config.ts` points both to one. Latin Modern, the font of LaTeX, is 236 KB in `dist/math/fonts`, and a page fetches a file of it only when it shows a letter of it. Its license goes into the notices.
- Different from T3 Code: no choice of font and size, and formulas in an algorithm take a click but no Tab stop, as an algorithm can have hundreds.
- Validation: `verify-pseudocode.mjs`, `hostState.test.ts`.

#### v0.0.8

- Render inline/display LaTeX, matrices and aligned equations with bundled KaTeX fonts.
- Support dollar and escaped-parenthesis/bracket delimiters while preserving code examples.
- Offer Copy LaTeX, Copy LaTeX with delimiters and Copy MathML on right-click.

#### v0.0.9

- Keep equations with their surrounding text and allow wide display equations to scroll horizontally in either layout.
- Open a floating equation preview by click or keyboard while retaining the LaTeX and MathML context menu.
- Preserve inline or display delimiters when copying LaTeX from the floating preview.

### Figures

#### v0.3.30 — maps, spreads and panels

- With the shared code of mt3 0.1.18-rev.11, a figure can be a heat map, a histogram, a box plot or points, have a log axis, and hold several plots. The value under the pointer or the arrow keys stands in a box beside it, and **Table** has a table for each plot.
- Not taken over: numbers in a file (the figure says so and shows its source), the menu for a map's colors, and the LaTeX view.
- Validation: `figure.test.ts`, `verify-figures.mjs`.

#### v0.3.29 — introduced

- A fence with the language `figure` is drawn as in mt3 0.1.18-rev.6, from the same reader and drawing code of its client packages. That code is a bundle of its own, loaded at the first figure.
- Only with **Figures and updates** on for the machine of the session. Trap: the settings of an older server decode as if it were on, so the server must also say that it can (`capabilities.sessionUpdates`); see `HostState.hasFigures`.
- A figure is black on white in every theme. Two to four in a row stand side by side when there is room.
- **Table**, **Show code**, **Copy code**, **Open large**, names that a click hides, and values under the pointer or with the arrow keys. A hit of a search in its source shows the source.
- A selection over a figure copies its fence, and a quote over it stands for its source, as in mt3. Words picked inside it are only those words.
- One that cannot be drawn says why and shows its source; an unfinished one is code until its closing line is there.
- Not taken over: the LaTeX view, copying as a picture, a button that copies the table, a Cite button on the figure, and the notes that ask the agent to fix one.
- Validation: `figure.test.ts`, `verify-figures.mjs`.

### Update pages

#### v0.3.29 — introduced

- A `t3-update:` link opens the page in an editor tab, one for each page. Without the setting, or on an older server, the link stays plain text, the group is not there and nothing is asked of the server.
- The group **Updates** below an opened session has a row for each page with its name and the mark **new** or **changed**; settled pages fold under **Settled**. Nothing in the list opens by itself.
- The page has its title, when it was last changed, a list of its sections with their times, and the sections as Markdown with figures. What is new since the reader last saw it is marked. It is read again when it changes while it is open.
- Reading a page tells the server that the user has seen it. So the tab asks for it only while it is on screen, and what changed is new again when the reader comes back.
- The host follows the pages of every connected machine with one subscription each (`src/host/updatePages.ts`). A machine that is away keeps its rows, and an open page says that it may have changed.
- **Settle**, **Open again** and a copy as Markdown. A tab is back after a restart, by the address in its state.
- Trap: an explicit reconnect closes the subscriptions without the event an unexpected drop gives, so `connect()` follows the pages again itself.
- Not taken over: earlier versions of a section, moving and deleting pages, marking one unread, copying its link, quoting a page into the message box, and keeping the reading place.
- Validation: `updatePages.test.ts`, `verify-preview-tabs.mjs`, and the calls of the host against a real mt3 0.1.18-rev.6 server.

### Two-column reading

#### v0.3.23 — message columns (fork features)

- T3 Code's way, ported: one virtual list with one scroll position in the last column; the columns before it draw the rows
  above its viewport. They live in the list's scroll node, so the browser scrolls all of them.
- A line or a block that cannot be split stands whole in one column, at most half a column high. Where a seam would have cut
  a block, a line in the other column says where it is and brings it over. A page exists once and moves between the copies
  of its row with `moveBefore`, so it does not load again.
- Scrolling back stops with the first message atop the first column, and columns that a newly opened chat leaves empty load
  older messages by themselves, at most four times.
- One column is the default, and nothing of this runs with it. A column has at least 40 characters; below that one column
  less is shown until there is room again. The chosen number is kept.
- Speed: each step of scrolling must style and draw only what moved. Three things broke that and must stay out: a selector
  on `[style]`, a size property set on the list again and again (a `ref` that changed with each render did), and the message
  rail in the same layer as the text.
- Validation: `columnLayout.test.ts`, `chatColumns.test.ts`, `verify-fork-columns.mjs`; measured next to T3 Code's web app
  with a graphics card and a chat of 4,000 rows.
- The list sorts its rows in the document half a second after a scroll. Taking a row out reloads a page inside it, so our
  patch moves it instead, only under `data-several-columns`: with one column the library's own code runs. Until that sort,
  the document order is not the order on screen, so a check has to read rows by position.
- The list can move its scroll position after the columns were placed, in the same frame, so they are placed again on its
  `scrollAdjust`. `verify-fork-columns.mjs` reads what each frame draws, also while text streams in.

#### v0.0.9

- Flow completed conversation blocks down the left column, then the right column, before the next pair of columns.
- Fill the left reading area without reserving a blank band for the right-column composer.
- Use the editor’s dimensions and font scale to choose Auto mode, with a native 1–10 sensitivity dropdown and global Off setting.
- Retain a one-column override and composer expansion independently for each editor tab.
- Keep oversized equations and other blocks in place with scrolling instead of moving them away from their explanation.

#### v0.1.10

- Remove the two-column engine, automatic switching, per-tab override and related settings after reports of lag.
- Retain equation scrolling, previews and copying in the single-column transcript.

## Worktrees

### Worktree management

#### v0.3.23 — removing is never forced

- Git refuses a worktree with edits, so the folder is looked at again after the project's own cleanup ran and is then
  removed without force. Not behind Fork Features.
- Validation: `worktrees.test.ts`.

#### v0.3.23 — tree (fork features)

- Projects, machines, checkouts and sessions as rows of 22 px, with today's actions in their menus.
- Worktrees whose folder is gone only stand together in one row. Forgetting them is left out: a drive that is away looks the
  same as a deleted folder, and a worktree without a branch can hold the only record of its commits.
- Off, the former list is unchanged.

#### v0.3.10

- Group by machine name, with repository headings only for machines with several repositories. **Machines** replaces **Groups**; visibility remains workspace-scoped and old repository preferences reset.
- Load paired-machine checkouts through their own server on tab activation and refresh. Keep cached rows and show errors when disconnected; hide local-only checkout management and settings on remote machines.
- Validation: typecheck clean; 737/737 unit tests; build and UI verification pass, including remote session counts, machine visibility, machine-only picker labels and multi-root headings. Screenshots: `/tmp/t3-vscode-ui/{tasks-machines,worktrees-machines,worktrees-machines-multiroot}.png`. No live paired-machine test or installer was run.

#### v0.2.0

- Built on `main` revision `e07321ee2be7912a547880cda5cc4bb77405eab6` (verified manifest **0.1.23**), on `feat/worktrees-from-main`; no code from the abandoned worktree branch is used.
- Add a Worktrees sidebar beside Sessions and Tasks without changing existing styles. Show each checkout once with its conversations and short branch label; open its folder in another VS Code window or start another conversation there.
- Create from a selected base, use an existing checkout/branch, or import a GitHub pull request through the T3 service. One to four explicit model allocations use separate checkouts; compare their files and open individual chats or native diffs.
- Bind the conversation before setup, retain a failed/cancelled preparation for retry, and wait for required setup before the first message. Store stable attempt identities to reconcile a lost creation response; retain the checkout and prompt on failure.
- Continue an idle root conversation in a new checkout with history preserved and optional copying of uncommitted files. Existing worktree conversations cannot be silently retargeted; provider-controlled subagents remain read-only.
- Review committed and local changes, apply selected files to an explicit checkout after conflict checks, and run service-backed commit/push/PR actions. Removal protects dirty/active/main checkouts and retains branch/history; a missing checkout can be restored.

#### v0.2.0 — local follow-up

- Collapse duplicate T3 project records under canonical Git common-directory groups and deduplicate checkouts. Null worktree paths resolve to their owning project root, including linked project roots. Repository-subfolder projects and symlink aliases keep their actual working directory and map to the containing physical checkout. Git submodules remain distinct; there is no recursive discovery.
- Replace the footer caption with a persistent Groups visibility picker scoped to the service/workspace. Label Main checkout, distinguish detached folders/commits, and mark the current window's checkout independently of active agents. Preserve service settings/action owners and preparation groups when repositories are combined.
- Nest subagent conversations using the Sessions hierarchy and ordinary-conversation counts. Replace the flashing loading row with the existing refresh icon's spinner; retain rows while loading. Scan periodically at the shared minute interval and promptly for checkout changes, rather than every conversation/config update.
- Allow conversations in the actual main checkout of a linked-root service project without running worktree setup there. Protect shared checkouts from removal, apply and environment cleanup when an agent from any visible service project is using them.

#### v0.2.6 — session branch policy

- Fix existing worktree sessions that could not continue after their checkout switched branch, for example after an agent ran `git switch -c`. Every send and **Retry setup** failed with "Cannot change an existing conversation’s checkout." because the binding compared the session's recorded branch with the checkout's actual branch. Sessions are now bound to the checkout folder; changing to another folder is still refused.
- **Follow the checkout** (default, like T3 Web): sending a message or retrying setup records the checkout's current branch (none for a detached HEAD) with a `thread.metadata.update` that changes only `branch`.
- **Keep the session branch**: a mismatched send is held with an explanation before setup runs, so no failed preparation is left behind. **Session checkout** shows the session and checkout branches, with **Use ‹branch›** and **Switch checkout to ‹branch›…**. Switching requires native confirmation and is refused with uncommitted tracked changes, an active agent/setup, a missing branch, or a branch Git has checked out elsewhere. It holds the same checkout lease as setup and removal.
- Policy scope: a project default (see Worktree environments and settings) and a per-session override in **Session checkout**. Overrides stay extension-local, at most 1000 per service/project, dropping the oldest first.
- Branch-only metadata updates carry `expectedWorktreePath` as a compare-and-set guard. The installed T3 0.1.1 server bundle shows the server rejects `thread.metadata.update` only on an `expectedEmpty` or `expectedWorktreePath` mismatch. The server itself sends the same branch-only updates to threads sharing a worktree when it renames a temporary branch.
- Local settings writes are serialized per file. Default values are omitted, so a `{copyEnv}` file stays readable by earlier builds until a non-default branch policy is saved. Switching refuses a detached checkout whose commits are on no branch, and refuses while any session in the checkout has an accepted message or active run.
- Validation: typecheck clean; 468/468 deterministic tests, with new host tests for follow, pinned hold/switch/adopt, retry of a held setup and detached refusal, and new settings tests for persistence, legacy files, concurrency and the bound. The new follow test fails on the previous code with the original error. `scripts/verify-worktrees.mjs` (new Session checkout branch and settings checks) and `scripts/verify-ui.mjs` pass. Both fixtures gained `pending.secrets`, which they had lacked since the 0.2.5 secret card. No live provider test; the change makes no model calls.
- Regression review: a fresh-context Sonnet reviewer found no blockers and nine non-blocking issues. Items 1–4 and 8 were fixed or verified as described above; the owner requested item 9, the 0.2.6 version bump. Items 5–7 were left as minor: the policy label can be stale when project settings fail to load, snapshots include the override map, and each send makes one extra Git listing. The final re-review approved.
- Installer: `target-installer/t3-vscode-0.2.6.vsix` (45 files, 3.18 MB) built from `d7b390b`. Published to the Marketplace stable release channel on October 24, 2026 (00:03 UTC) with the owner's explicit authorization; not published to Open VSX. ZIP integrity, version 0.2.6, publisher `hungtienhuang`, `preview: false`, no prerelease property and the new code in both bundles were verified. SHA-256: `c95f4864aa6fb220e85fcf1201582ba6876c270fc22937f72ae6fe2a0ee34e09`.

### Worktree environments and settings

#### v0.3.7

- Read T3 settings from the server config stream to match the current server contract.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

#### v0.2.0

- Read and save all native counterparts through T3 settings: project actions, setup wait/background behavior, base/origin defaults, branch prefix, submodules, machine worktree directory and supported cleanup policies. Preserve unrelated service overrides and action metadata. Unsupported server fields are disabled rather than silently saved locally.
- Import project actions from `t3.json` explicitly. Local environment-file copying and Python profiles stay extension-owned and are shared by this extension’s windows for the same service/project.
- Support a directory or stable per-worktree Conda name, environment-file creation or cloning, custom setup and editable packages. Conversations sharing a checkout reuse its identity. Verify interpreter and editable source locations; block required setup on failure.
- Project actions and the environment terminal use an explicit Conda command helper. Agent messages include that helper; arbitrary provider shell commands are not automatically activated. Root environments are never claimed, cloned source environments are never removed, and cleanup requires ownership proof.
- T3 Web has no UI for the extension’s Python profile. Web-created checkouts can be prepared from the extension. An extension-only automatic environment cleanup setting defaults on: opening/refreshing Worktrees starts a persisted 24-hour grace period after confirmed checkout removal, then removes only owned environments on a later check. Git/parent identity, ownership, active work and shared leases are rechecked; moved, inaccessible and still-registered checkouts stay protected. Missing environments only update records. Session/branch history is retained, and older records without removal identity remain untouched. Restored checkouts reuse retained named environments or rebuild cleaned ones and rerun setup/editable verification, including when Git assigns a different administration directory.

#### v0.2.6 — session branch policy

- Add **Session branches · extension only** to Worktree settings: the project default for sessions whose checkout changes branch (**Follow the checkout** or **Keep the session branch**). It is stored with the extension-local `.env` copying preference and never sent to the T3 service. Older local settings files read as Follow. Saving the form keeps per-session overrides.

## Providers and usage

### Models and provider instances

#### v0.3.22 — one list on all your machines (fork 0.1.17-rev.4)

- On the owner's own machines, shared model visibility, order and stars change the list T3 Code keeps for all of
  them. A plain write had become each machine's own exception there, which later changes in T3 Code no longer
  reached. A machine that has its own list changes only that one; other people's and older servers are as before.
- A list travels whole, so what the owner's connected machines have is merged first: a machine that missed a change
  does not take it away from the others. A machine removed in T3 Code is left out as soon as the removal is known.
- A change made in a chat on somebody else's machine also changes the shared list on the owner's machines. Those with
  their own list keep it; if all have one, only the chat's machine changes, as in T3 Code.
- Validation: `src/host/modelPreferences.test.ts`.

#### v0.3.16 — shared model preferences on the fork

- Opt-in model visibility and order come from each conversation's supported fork server. Send targeted changes to all connected, compatible servers with the same provider instance and driver, merging orders to preserve machine-specific models.
- Disabling the setting restores saved VS Code preferences. The picker also shows local preferences while waiting for server settings. Shared updates leave the local store intact.
- Cache fork setting values on configuration changes and reuse mapped server model preferences across views until the settings snapshot changes.
- Verification: unit tests cover the preference source switch, compatible provider matching across connected machines and machine-specific model order. An isolated live fork server confirmed favorite and visibility updates and local preference restoration with no provider turn.

#### v0.0.1

- Read installed providers and model catalogs from the T3 server, including ACP instances.
- Allow model selection before the first message.

#### v0.0.4

- Apply capability-driven model options and provider-instance search.

#### v0.0.7

- Show compact provider marks and retain account identity across provider instances.

#### v0.1.16 — local preview

- Add per-instance show/hide and reorder controls to the picker, with counts based on visible models and explicitly enabled legacy models in their saved order.
- Import T3 Web's browser-local visibility and ordering explicitly, retaining server-advertised custom models, existing selections and independent drafts.
- Keep valid custom provider IDs such as `constructor` independent of inherited JavaScript object properties when looking up or editing preferences.

#### v0.1.16 — source revision, installer pending

- Remove the manual T3 Web import button, Command Palette entry, bridge action and JSON parser. Model controls store preferences only within the extension, without changing T3 Code.
- Keep existing saved visibility and ordering, server-advertised custom models and independent conversation drafts. Update the model drag mockup to match the simplified footer.

#### v0.1.16 — drag ordering

- Replace Manage models arrows with grip-only pointer/touch dragging and Alt+Up/Down. Keep hidden/legacy models reorderable without changing selection, favorites or visibility.
- Show a drag preview/insertion line, scroll near list edges and cancel on Escape, pointer cancellation, closure or catalog/filter changes. Disable ordering for partial search/Favorites lists.
- Validate the complete provider order before saving, reject stale/cross-provider destinations, retain confirmed preferences on failures and broadcast successful changes across views.
- Pass typechecking, deterministic persistence tests and the complete isolated multi-view browser suite, including mouse, touch, keyboard focus, cancellation and search guards.

### Model search and favorites

#### v0.3.16 — shared favorites on the fork

- Opt-in favorites use the same server preference source and cross-machine update rules as visibility and ordering.

#### v0.3.15 — T3 Code 0.1.11 fixes

- A model the server reports twice appears once in the picker and model management (#31590).

#### v0.0.4

- Add fuzzy model/provider search, favorite models and keyboard selection.

#### v0.0.7

- Retain favorites while moving appearance controls into native Settings.

#### v0.1.16 — local preview

- Apply saved visibility and ordering to provider lists, search and Favorites without altering the server catalog or current conversation.
- Import browser favorites by provider-instance identity and persist all model preferences together, preserving earlier extension favorites during migration.
- Retain the last confirmed preference snapshot during native storage writes and restore the optimistic VS Code cache on failure, including failed recovery writes.

#### v0.1.16 — source revision, installer pending

- Retain existing favorites and preference storage after removing browser import, including per-instance identity, broadcasts to other chat views and recovery after failed writes.
- Replace browser-copy instructions with the extension's local model controls. Validation is recorded below before the removal commit.

### Effort and permission controls

#### v0.3.21 — effort shortcuts (T3 0.1.17)

- **Ctrl+Shift+,** lowers and **Ctrl+Shift+.** raises the reasoning effort without opening the
  picker, as in T3 Code 0.1.17 (Control on macOS too). Levels follow the model's catalog order and
  wrap around. Ultrathink, which T3 writes into the prompt, is skipped, and a prompt that already
  starts with a typed Ultrathink is left alone, so a keypress never edits the draft.
- They are VS Code keybindings (**T3 VSCode: Composer: Increase/Decrease Effort**, rebindable in
  Keyboard Shortcuts) that apply only while a T3 chat has focus. VS Code draws webviews outside their
  view pane, so its `focusedView` context never names the Secondary Side Bar chat; T3 chat webviews
  report keyboard focus and blur, and the extension sets `t3-vscode.chatFocused` for the bindings
  (chat tabs also match on their active webview panel). Only the webview's own focus report sets
  it; choosing a chat for commands (a preview opened with preserved focus) does not, and blur, hide
  and close clear it. VS Code's own bindings for these keys
  (in-place replace and breadcrumbs) need a text editor, so they keep working there.
- Validation: `src/shared/modelOptions.test.ts` covers the stepping order and `src/host/bridge.test.ts`
  the focus tracking. In real VS Code (`verify-edh.mjs --t3-017-only`), both keys step effort in a
  chat tab and in the Secondary Side Bar chat, and do nothing to the chat or the file from a focused
  text editor.

#### Unreleased — options in the model picker; all four permission levels

- Reasoning effort moves from the composer row into a Reasoning column in the model picker. Speed and
  Ultracode join the picker footer. The trigger shows `Model · Effort`, plus the premium-speed icon.
- Choosing Ultrathink still edits the prompt through the same handler as before, so the composer's
  native undo is unchanged.
- Ultracode, now a boolean option upstream, is offered where the model advertises it.
- The picker's width limit grows from 480px to 560px. Below 420px the Reasoning column wraps under
  the model list. The narrow overflow menu is now "Permissions and worktree".
- The permission list falls back to every contract mode, including Auto-accept edits, when a
  provider does not report its modes. This matches the host's fallback.
- Validation: `scripts/verify-ui.mjs`, `scripts/verify-views.ts` and the native-undo gate in
  `scripts/verify-edh.mjs` now choose effort through the picker (same assertions).

#### v0.3.7

- Detect advertised effort selectors by their reasoning role as well as recognized option IDs.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

#### v0.3.7

- Add a **Speed** control beside Effort for models whose server catalog advertises a `serviceTier` select (Codex: Standard, Fast, Ultrafast…) or a `fastMode` boolean (Claude, Cursor). It is matched by descriptor id and type, not by provider, so a provider that starts advertising one gets the control with no extension change. Models with neither show nothing.
- A tier above Standard is tinted with a bolt and a "costs more" tooltip; unrecognised tier ids count as premium. With nothing picked the control shows the server default (for Codex this reflects `service_tier` in the user Codex config) marked "(Default)". The server does not report the tier a running Codex thread actually used, so this is the configured default, not a guarantee. Picking a speed uses the existing `setModelOption` path and validation.
- The scheduled task editor has the same Speed select with a "Server default" entry that clears the option. New setting `t3-vscode.scheduledTasks.defaultSpeed` (`standard`, default, or `inherit`) controls what new tasks start with: `standard` stores the model's own standard option (`serviceTier: "default"` or `fastMode: false`) so an unattended task does not silently inherit a fast tier; `inherit` stores nothing. Standard is the tier with id `default` (or `fastMode: false`); a model whose tiers lack one gets no pin and behaves like `inherit`. It applies only when creating a task (and when changing a new task's model); saved tasks keep what they stored.
- Design reference: T3 Code's `CodexProvider.ts` (`serviceTier` descriptor), `codexModelOptions.ts` and `TraitsSpeed.tsx` at `pingdotgg/t3code@9826dbb9`, and the same code embedded in server 0.1.3.
- Validation: typecheck clean; 622/622 unit tests (new: speed cases in `src/shared/modelOptions.test.ts` and `src/host/scheduledTasks.test.ts`); `pnpm build`. Fresh-context Opus regression review against `a6dc78e`: first BLOCK (choosing "Server default" did nothing when speed was the only option; fixed with a tested `selectionWithSpeed`) plus five nits (a stored tier the server stopped offering showed as the default, inconsistent setting fallback, compact-width measurement, docs order and overstated Standard pin; all fixed). Its re-review of the final tree: APPROVE WITH NITS, no regressions. Accepted nit: the composer cannot clear a stored tier the model stopped offering back to the server default (it can pick an offered tier), matching how Effort behaves. Not exercised against a live server advertising `serviceTier` or in a VS Code window.

#### v0.2.7

- Mark the effort level the server advertises as the model's default with "(Default)" in the composer's effort selector and the scheduled task editor, matching T3 Code's own picker. The marker comes from the descriptor's `isDefault` flag; nothing is inferred or hard-coded.
- The tag also shows on the closed selector by owner choice: an open-list-only variant (a hook tracking native popup state) made the label jump when the list opened and was dropped.
- Validation: typecheck clean; 469/469 unit tests pass on the merged tree (new: default-label test in `src/shared/modelOptions.test.ts`). Fresh-context Sonnet regression reviews of the change (against `5f6a63f`, and again of the merged candidate against `31296db`): APPROVE, no findings; it confirmed no script or test selects effort options by label text and option values are unchanged. Native/e2e verify scripts were checked statically, not run. Merged onto upstream 0.2.6 (`31296db`): only version, CHANGELOG and feature-history needed manual resolution.

#### v0.2.2

- Fix Ctrl+Z losing the composer's history after choosing Claude's Ultrathink effort: the prefix was written while the effort select had focus, so the textarea was reassigned instead of edited natively. Both prefix writes now take focus first, like quote insertion does. An undo audit confirmed paste, quote, caption, reference and formatting writes still preserve history.

#### v0.0.1

- Expose provider/runtime mode choices before sending the first message.

#### v0.0.4

- Use advertised effort defaults and handle Claude's prompt-based Ultrathink option.

#### v0.0.5

- Place plain effort and permission selectors below the composer.

#### v0.0.7

- Remove the redundant delivery dropdown and preserve supported options in narrow layouts.

#### v0.1.13

- Place model, effort and permission selectors together at the bottom left inside the composer, retaining narrow overflow access.

### Account usage

#### v0.3.25 — the mark for an even pace (fork features)

- The mark is T3 Code's: time left as a share of the window, none for a limit just begun and unused. A pooled bar has the mean of its
  accounts, as one account's reset would put it in the wrong place.
- Validation: `usage.test.ts`, `verify-ui.mjs`.

#### v0.3.23 — names of accounts (fork features)

- An account named in T3 Code shows that name in the usage box, the status meters and their list. Renaming stays in T3 Code: it
  writes to every machine that has the account, each with its own permission.
- Validation: `usage.test.ts`.

#### Unreleased — model filter removed; header dropdowns match

- Remove the per-model usage filter added earlier in this cycle. The header had no room for a third
  control, and it squeezed the account select; the panel already lists each model quota.
- Drop the `.usage-display-choice` size override (`.625rem`, `padding: 0 2px`, from `053d19f`) so
  "Pooled" matches the account select. It still sizes to its content.
- Validation: `scripts/verify-ui.mjs` asserts the filter is gone and both dropdowns compute the same
  font size and padding.

#### v0.3.7

- Distinguish accounts by workspace when pooling or splitting usage, and show workspace identifiers where available.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

#### v0.0.6

- Show T3-reported provider usage windows and reset times.

#### v0.0.7

- Start Account & Usage collapsed and add a dedicated usage editor tab.
- Keep separate subscriptions separate and deduplicate accounts sharing credentials.

#### v0.0.8

- Add Refresh and the selected account's reported update time inside Account & Usage without opening it by default.
- Keep the dedicated Usage tab's refresh action and update time.

#### v0.0.9

- Remove the separate Usage editor and its header shortcut and consolidate additional quota windows, notices and provider links in the sidebar.
- Remove the Remaining label from the Account & Usage summary.
- Open the selected account’s expanded sidebar section from its status meter or the Account & Usage command.

#### v0.1.13

- Label the existing configuration action **Status meters** without an ellipsis, preserving refresh and last-update information.

#### v0.1.21

- Halve the panel to about 186px: each meter is two lines, with the reset time as a dim suffix on the value and the bar beneath, and a window the account does not report is one line rather than two.
- Move Status meters out of its own row into an icon beside Refresh, with a deliberately different shape because it opens another view rather than acting in place.

#### v0.2.3

- List usage windows shortest to longest: session, week, model-specific weeks (e.g. Weekly Fable), month, then anything else. Previously the order was month, week, session with model-specific quotas appended after. Only reported windows are listed (so Codex shows just Week; an account reporting only model-specific weeks treats the first as its Week); when none are reported, the Session/Week/Month rows remain as “not reported” placeholders.
- Status bar meter text and tooltip follow the same order (`S · W · M`); when a general Week is reported, model-specific quotas appear only in the tooltip and sidebar.

#### v0.3.3

- List providers, not accounts. Each provider merges its harness account with every account T3's usage hubs (`usageLimitSources`, e.g. CLI Proxy) report, using T3's own account identity and freshest-read merge (`collectLimitAccounts`), so the hub configured in T3 needs no setup here. The title reads `Claude · 3 accounts`, `Claude · <email>` for one, or `Claude` when nothing reports; the plan line reads `Claude Subscription ×3 · via CLI Proxy`.
- With several reporting accounts, a compact dropdown beside Refresh chooses **Pooled** (default; each window's average used share via T3's `collectLimitPools`, resetting with the soonest account, named on hover) or **Per account** (one equal-length bar per account in each window, accounts in the same soonest-session-reset order everywhere, email and reset on hover). It is stored in `t3-vscode.usage.panelAccounts`.
- Treat an API-key harness (`auth.type` `apiKey`, an “API Key” auth label, or, heuristically, a Codex JSON-RPC -32600 probe failure with no signed-in address on servers that predate T3 marking API keys unsupported) as unavailable: its windows read “unavailable” and its probe error is no longer listed. Hub errors and other probe failures still show, scoped to the selected provider plus hub notices.
- Mockups: two revisions reviewed with the owner before implementation (pooled/per-account panel, API-key state, hub failure, status-bar options).
- Validation: typecheck clean; 577/577 unit tests; `verify-views.ts` 16/16 PASS including a new three-account CLI Proxy scenario (pooled 61% average, six equal-width per-account bars, email on hover, silent -32600), with a later run stopping at the known resize flake. Fresh-context Opus regression review against `e93e17a`: APPROVE WITH NITS; seven of eight nits applied (stable pooled item ids, tooltip probe reasons, Codex-only -32600 heuristic, workspace-aware save, at-least-one window, doc fixes), then APPROVE. Unpublished installer `target-installer/t3-vscode-0.3.2-account-usage-ab9deb5.vsix`, built from a clean checkout of `ab9deb5` (manifest unchanged at 0.3.2).

#### v0.3.4

- Split the plan line in two: the plan (`Claude Subscription ×3`) on its own line, and the hub it is pooled from (`CLI Proxy`, or a machine address) on a second, right-aligned line without "via".
- Move the folded-section chevron and title to where a native view pane draws its twistie and title (4 px inset, 4 px gap; previously 10 px and 6 px). This applies to Account & Usage and Environments.

#### v0.3.5 — compact header

- Compact the header to three rows, superseding the v0.3.4 two-line plan split: the Pooled/Per account choice sits beside the provider dropdown at its height; the hub or machine sits beside Refresh and Status meters at the update time's size; the plan shares a row with the update time, which is right-aligned and moved up into the buttons' empty padding. The first window follows directly. Font sizes are unchanged. Bar tracks use 36% of the text colour instead of the input border colour, which was nearly invisible on light themes. Mockup: `docs/mockups/account-usage-compact.html`, three revisions reviewed with the owner.
- Without a plan, the update time joins the actions row (beside the hub, or alone on the left as before) instead of sitting by itself on its own line. `verify-views.ts` checks this in the plan-less Codex case.
- Refresh and Status meters stay pinned to the right edge when a provider has a plan but no hub or machine, the usual local sign-in. The previous change left nothing before them in that case, so they slid left. The 0.3.5 release regression review found it; `verify-views.ts` now checks the buttons' right edge with and without a plan.
- Validation: typecheck, 605/605 unit tests, `pnpm build`; `verify-views.ts` PASS, with row-alignment, font-size and right-alignment assertions replacing the old right-aligned source line check (screenshots match the mockup); an earlier run stopped at the known resize flake after the usage checks passed.

#### v0.3.6 — exhausted accounts leave the pool

- In **Pooled** mode, an account whose general 7-day window is used up no longer counts its 5-hour, model-week (such as Fable) or monthly windows towards the pooled figure, since it cannot be used until that week resets. Its 7-day window still counts in the weekly average, and the soonest-reset hover skips it for the other windows. A window reported only by exhausted accounts keeps all of them, so no meter disappears; an account without a general weekly window is never excluded. **Per account** mode and all visuals are unchanged.
- A model week such as Fable keeps the average over the usable accounts, but its reset is the earliest reset among the locked-out accounts' same window, since that is when more of it comes back (owner request; no extra hover text).
- The provider title for several accounts is `Claude · (3)` instead of `Claude · 3 accounts`, which did not fit a narrow side panel. Text only.
- Validation: new unit tests covering three accounts with one exhausted, a 24 h/72 h Fable scenario, per-account columns, the all-exhausted fallback, a no-weekly account and a single exhausted account.

#### v0.3.8 — compact sections and foldable windows

- When a provider reports more than one kind of limit (Claude's Session / Week / Fable, Kimi's week and month), each window folds to its title line, in both Pooled and Per account views. Folded, a per-account window shows the lowest remaining share and a pooled one keeps its value. A provider with a single window (for example Codex's weekly limit) never folds. Folded windows are remembered per provider in the sidebar's view state.
- Usage rows and machine rows use less vertical space. Per-account bars keep a 3 px gap; machine rows, chips and actions are tighter.
- Validation: browser fixture checks bar spacing, folding and the "lowest" title in Per account, folding in Pooled, and that a single-window provider has no fold. Screenshots: `sidebar-compact.png`, `usage-folded.png`.

#### v0.3.9 — per-account folding only

- Only the **Per account** view folds usage windows; **Pooled** windows are one line each and no longer fold.

### Status bar meters

#### v0.3.34 — one account in the usage box

- The list under the heading also has the single accounts of a provider, when it has several, below the provider's row. The meter and
  the box then show that account alone, whatever **Configure Status Meters** says. It is offered with a single provider too.
- T3 Code's own usage box lists providers only, so the accounts follow its limits list: the name the user gave, else the address, in
  the order of the bars (the soonest reset first). Rows that look the same, as all addresses do in broadcast mode, add the plan or a number.
- The choice is one for all machines and means the account, not the machine: signed in to it on another machine too, the box shows it
  there as well, since its limits are the same. An account that reports no address, such as Muse's, belongs to its machine (`usageMachine`);
  a usage hub's accounts belong to this computer in every conversation. Where it is not signed in or does not report, **Automatic** applies until it is back.
- While something is chosen the list stays, even with one account left, because the way back to **Automatic** is in it.
- Trap: a row's link stands readable in the page, so it carries a number for the account, never its key, which holds the address.
- Validation: `usage.test.ts`, and `verify-machines-picker.mjs` in real VS Code, also in a gray theme and in broadcast mode.

#### v0.3.25 — the mark for an even pace (fork features)

- Drawn into the hover's bars, one per account. The hover is redrawn when a mark moved by about 5 %, not every minute, because VS
  Code closes an open hover then.
- Validation: `usage.test.ts`.

#### v0.3.23 — a steady usage box with a list

- Set a status bar item's fields only when something shown changed. VS Code compares a tooltip's `isTrusted` by
  reference, so sending the same tooltip again closes and reopens the hover. Items also belong to a place instead of a
  provider, so another provider changes the text there instead of removing the item.
- The heading opens a list of providers inside the hover, as in T3 Code, and replaces the separate **Choose Usage
  Provider** picker. VS Code cannot show a menu in a hover, so opening the list redraws the hover's text; it folds after
  a choice or 30 seconds.
- The heading is drawn as a button and the list as a menu, with the current choice highlighted: pictures inside links,
  because a hover allows no borders or buttons. Screen readers get their text.
- Bars and provider icons are images: hovers drew the block characters unevenly and show no icons from extensions.
- `scripts/verify-machines-picker.mjs` checks in real VS Code that the open hover survives 40 updates, and the list.

#### v0.3.21 — remaining usage and provider choice

- Show remaining quota in hover bars and choose a provider from the hover. The choice stays on this machine; configured meters return if that provider is unavailable.
- Review fix: the choice only decides which provider shows. It stands in for the active conversation's provider, so per-account display and pinned accounts still apply within it; **Follow configured meters** restores every pinned meter.

#### v0.3.19 — pooled usage hover

- Show the account count and one segment per reporting account for each window. Hatch reports waiting to refresh.
- Keep the pooled percentage, the next reset and its account, and management links in the hover.

#### v0.3.18 — usage hover

- Show the provider and plan, usage bars, reset times and the next account to reset. Keep account links in the hover and remaining allowance in the status bar.
- Show **Waiting to refresh** for expired reports in the status bar, hover and Account & Usage. An expired weekly limit no longer affects the pool's current windows.

#### v0.3.7

- Keep usage pins workspace-aware; legacy account pins continue to match their workspaces.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

#### v0.3.3

- Configure Status Meters is two steps: **Pooled** (one meter per provider, average remaining) or **Per account** (`t3-vscode.usage.statusBarAccounts`), then the providers (`t3-vscode.usage.pinnedProviders`) or accounts to pin, Follow the active conversation, and the windows shown (`t3-vscode.usage.statusBarWindows`: Session, Week, model weeks, Month; default Session, Week, Month). Accounts pinned before pooling still pin their provider, and unpinning the provider releases them.
- A pooled meter's tooltip gives the average remaining per window, the soonest-resetting account, and each account's own figures.

#### v0.2.3

- Order compact meters and tooltips by Session, Week, then Month, with model-specific weekly quotas between Week and Month in the tooltip.

#### v0.0.7

- Show small provider marks with month/week/session remaining percentages.
- Allow following the focused conversation or pinning specific accounts.

#### v0.0.8

- Label windows as `M   — | W  83 | S   —%` and preserve `—` for unreported limits.

#### v0.0.9

- Open sidebar Account & Usage for the clicked meter’s account.
- Show only reported month/week/session percentages, name a single reported window in full and explain missing data on hover.
- Remove the status-bar ellipsis and point to Configure Status Meters in the Command Palette.

#### v0.1.18

- Refresh provider usage automatically once the extension connects, so meters no longer show `Usage unavailable` until a manual refresh, and again on reconnect.
- Add `t3-vscode.usage.refreshIntervalSeconds` (default 60, minimum 15; `0` disables periodic refresh) under Usage settings. Changes restart the timer immediately and the timer is disposed with the extension.

#### v0.1.19

- Keep a background refresh from delaying a message: defer any refresh that falls due while a view is sending or a live session is running, release it as soon as the host goes idle, and force one through once the meters are five intervals stale — five to six in practice, because the next tick carries jitter. Continuous work therefore never defers a refresh indefinitely. Busy never defers the first refresh after connecting, because empty meters are worth more than the wait, and a refresh already under way cannot be called back.
- Raise the `t3-vscode.usage.refreshIntervalSeconds` default from 60 to 300 seconds; an interval already set in settings is unchanged. The default was 60 when the setting was introduced in v0.1.18.
- Spread each delay with up to 20% random jitter so a fixed cadence cannot keep landing on the same keystrokes. The effective wait is therefore one to 1.2 intervals.
- Refresh only the provider instance behind a single displayed meter, preferring an installed and enabled instance of that account; sweep every instance whenever several meters are shown, because a targeted refresh advances only the instance it names. Explicit refreshes — the Account & Usage button and the provider setup check — always rediscover every instance.
- Pause automatic refreshes while no meter is displayed and hold the due refresh rather than consuming it, so the connect refresh still runs the moment a meter appears. Account & Usage, which lists every account, then updates only on its own refresh action.
- Scope the busy signal to unarchived threads, so a stale `activeRunId` on an archived session cannot defer refreshes indefinitely.
- Treat a reconnect, or a meter reappearing, as a request a completing refresh cannot satisfy, so a hung refresh never swallows the next one. An ordinary interval tick that arrives mid-refresh is still satisfied by it and never runs back to back.
- Verified against `7e19b2d` by three rounds of fresh-context regression review, which found nothing blocking; the third round reviewed the final state, including the reconnect and reappearing-meter handling, and its remaining notes are non-blocking. 222 deterministic tests, TypeScript checking and full builds pass.


#### v0.1.21

- Raise the `t3-vscode.usage.refreshIntervalSeconds` default from 300 to 600 seconds; jitter makes the real gap 600 to 720.
- Add **T3 VSCode: Refresh Usage Meters** to the command palette, which refreshes the figures now rather than waiting for the interval. It is distinct from Configure Status Meters, which only chooses which account the status bar shows.

#### v0.2.0 — local follow-up

- Inherit the shared minute-based refresh interval unless usage has an override. Preserve explicit legacy seconds settings, connection/manual refresh, displayed-account targeting, jitter and busy/staleness gates. Disabling periodic refresh drops a deferred periodic request, and large intervals cannot overflow into rapid timers.

### Shared refresh settings

#### v0.2.0 — local follow-up

- Add a 10-minute default plus nullable usage and worktree overrides under native Refresh settings. All new settings use minutes, accept fractions and apply immediately; zero disables periodic refresh. Sessions/tasks continue streaming updates, while display clocks, retries and debounces keep their existing purpose.

## VS Code integration

### Native file links

#### v0.3.20

- Windows drive links in saved and new messages open with their original line and column. VSIX links reveal the package in the system file manager without installing it.
- A Windows VS Code test exercised four path formats and confirmed that Explorer selected the requested VSIX without installing it.

#### v0.3.15 — T3 Code 0.1.11 fixes

- A `~/` or `~\` file link opens from the home folder, not the thread folder (#38510).

#### v0.0.1

- Provide file-open actions from chat.

#### v0.0.5

- Resolve relative paths, file URLs and line/column ranges in native editors.

#### v0.1.20

- Reveal a linked directory in the Explorer instead of failing to open it as a document. A link that names a line keeps its previous path and pays for no extra lookup.

#### v0.1.21

- Leave a web link to the webview host, which prompts before opening. The link carried both a real href and a handler calling `openExternal`, so the browser opened immediately whether or not the prompt was answered, and Cancel did nothing.

#### v0.3.0

- Map file links in remote sessions into the matching local checkout instead of resolving them on the remote machine.

### Editor references

#### Unreleased — PDFs of messages, and the page

- The name of an attached PDF opens it in VS Code's own PDF editor, from a private copy in the extension's own storage, whichever machine the session runs on: in a message, in its text, in an answer and in a guest's message. Where nothing shows PDFs it goes to the browser, as VS Code would only say that the file is binary. A link to a PDF on the disk opens the same way; it used to fail as a text.
- The reference of an attached PDF is `file:name.pdf?attachment=id`, without a folder, as the agent knows it by its name; the path of the copy would mislead it, above all on another machine. The id tells two versions with one name apart, and a click opens that one; a link without it, as an agent writes it, opens the newest. The copy's own path (`attached-pdfs/id/name.pdf`) tells which attachment it is, so **Alt+K** still knows it after VS Code restored the tab. Windows writes the drive letter of a path small or large, so paths are compared with `path.relative`.
- A minute after the start, copies that no tab shows and nobody opened for a week are removed, only from that folder.
- The page takes up to 6 s to find, so the chat is chosen when the key is pressed. If it is closed by then, nothing is added.
- To see whether a viewer copied, the clipboard is emptied first and filled again: it can hold the same words already, from the quote before.
- **Alt+K** names the page, for a PDF on the disk too. Viewers do not tell it, so `pdfPages.ts` searches the words in the file with pdf.js, the app's version. Words on several pages get none, and a message says so.
- Trap: pdf.js's legacy build crashes VS Code's runtime (Electron 43.8) while it loads, and the modern one alone fails in Node 24. The legacy worker with the modern library works in both. It runs in a process of its own with a time limit, so a crash or a huge file costs only the page.
- Different from T3 Code: for an attached PDF it does not search the LaTeX source in the workspace.
- Validation: `pdfReference.test.ts`, `hostStateRemote.test.ts`, `chosenChat.test.ts`, `verify-attached-pdf.mjs`, and the undo gate, which quotes with VS Code's own viewer in both kinds of tab; tried in real, hidden VS Code 1.151 from opening to the quote, with its own PDF viewer (**Alt+K** alone) and with LaTeX Workshop 9.13.4 (**Ctrl+C** first).

#### v0.3.28 — words of a PDF

- **Alt+K** in a PDF tab adds the marked words as the lines of their LaTeX source, found with T3 Code's own search (`latexSource` from the vendored packages), or as the PDF with the words. Nothing marked adds the whole PDF and says how to add words. Two quotes of one PDF are two references.
- No viewer tells what is marked, so the words come through the clipboard: the copy command, and then the text that was there comes back (`PdfWords`). It only reads before that; a mark written into the clipboard first would destroy a copied picture even when nothing is marked.
- LaTeX Workshop's viewer ignores the copy command and copies only on Ctrl+C. So a text copied since the PDF came to the front counts, once, and a message shows its first words; an older one never does, nor one from before the person came back from another program. What is copied in another part of the same window (the terminal, a chat) while the PDF stays open cannot be told apart. For that the extension has to be awake when that viewer opens (`onCustomEditor:latex-workshop-pdf-hook`): without it, the first Alt+K after a start added the whole PDF.
- Different from T3 Code, which draws PDFs itself: there the words around the marked ones help the search, and the label can say the page.
- Validation: `pdfReference.test.ts`; tried in real VS Code with LaTeX Workshop 9.13.4 and `tomoki1207.pdf` 1.2.2.

#### v0.3.25 — Add to Chat (fork features)

- One entry in the menus of the editor and the Explorer, with T3 Code's name. Without a selection it is the whole file. The keys and
  `t3-vscode.insertReference` stay; the old menu entry shows only with fork features off.
- Validation: `editorReference.test.ts`, `commands.test.mjs`. The menus themselves need real VS Code.

#### v0.3.20

- The secondary sidebar inserts references in order after restoring the draft. Each insertion has its own undo step.

#### v0.2.0

- Relabel reference chips and recognized tokens when a draft’s checkout changes, keeping source URI, captured text, range and composer selection. Native file links resolve against the originating chat view.

#### v0.0.4

- Add precise editor selections with Alt+K or the editor context menu, including unsaved text.

#### v0.0.7

- Keep references targeted at the focused chat when a Usage tab is open.

#### v0.0.8

- Mark a new conversation as used as soon as a native editor reference is added.

#### v0.0.9

- Open an editor chat when no chat is available and preserve the last focused editor target while browsing sidebar usage.

#### v0.1.12

- Add Ctrl+K for selected editor text, Cmd+K on macOS, and retain Alt+K and the context-menu action.
- Insert readable file/range references at the saved prompt cursor or replace selected prompt text in the last-used open chat.
- Preserve exact unsaved source snapshots through sending, queueing, steering and draft handoff, and omit snapshots whose inline references were removed.
- Refresh repeated selections, distinguish different selections with the same line label and restore prompt focus after opening a chat.

#### v0.1.20

- Keep the `@` visible in the sent message: references now send as `[@path:12-40](uri#L12-L40)` instead of dropping the prefix.
- Accept whole-file references with no range or snapshot, so `@` menu picks and editor selections share one format.

### Assistant citations

#### v0.3.28 — the comment box moves and resizes

- As in T3 Code: drag its edge to move it, the corner of its text field to resize it. It always stays inside the tab.
- Validation: `verify-label-words.mjs`.

#### v0.3.26 — reply to an own message (fork features)

- **Reply** also stands below the user's own messages, from T3 Code fork 0.1.18-rev.3 on, whose server tells the agent whose message it is. The label keeps the words of pictures, which a citation leaves out.
- In a fork it also goes to an own message that the fork took over. The host accepts it only as what it is: the user's as the user's, the agent's as the agent's.

#### v0.3.25 — Cite at once, and back to the source (fork features)

- As in T3 Code, Cite inserts without asking for a comment, one undo step. The comment moved to the pencil on the chip, and a click
  on the chip or on a sent quote goes to the source, also in the user's own messages.
- Validation: `verify-fork-add-to-chat.mjs`, `verify-message-options.mjs`.

#### v0.3.15 — T3 Code 0.1.11 fixes

- A citation jump moves focus to the cited response unless an input or the composer has focus (#37813).
- The **Replying to** chip keeps its icon and text on one line; only the text truncates.

#### v0.3.14 — reply to a response

- Reply to an assistant response (T3 Code 0.1.10, pingdotgg/t3code `c0f85e7f79`): a Reply button
  beside Copy (and Fork on a run's final answer) puts a reply token at the start of the composer
  with a "Replying to" chip; replying to another response replaces it, replying to the same one
  changes nothing. Insertion is one native undo step, like quotes.
- The message carries T3's `response` context record: the response's identity, its opening (at most
  300 characters), its item id and the subagents it reported on, so the agent rereads the rest itself.
  Sent messages from any client show "Replying to …", which opens the response.
- Offered only when the conversation's own machine (local or paired remote) runs T3 Code 0.1.10 or
  later; previews count, unknown versions hide it. A 0.1.9 server silently drops a record it cannot
  decode (`ForwardCompatibleArray`), so the message would lose its link. The host refuses a reply to
  an older server, to a response this conversation does not show (a fork may reply to responses it
  carried over from its source), to another machine, or with a longer opening than the composer
  captures.
- Drafts keep a reply across reload; copy/paste keeps it only with the session clipboard nonce.

#### v0.3.13 — no blank-line gaps around quoted tables

- The comment popup preview and the selection menu's "Copy as text" collapse the runs of blank lines a selection picks up across tables and other blocks, as quote cards already did. "Copy as Markdown" and the saved quote text are unchanged.
- Review and validation: fresh-context Sonnet regression review of `v0.3.12..653e4e6` APPROVE WITH NITS (no regressions; native undo untouched; nits accepted: copied code blocks also lose repeated blank lines, call sites lack a dedicated test). Typecheck clean, 793/793 unit tests.
- Native-undo gate: failed deterministically on this machine at the sidebar setup click after revealing an editor (both webviews blurred, workbench focused), also on unchanged v0.3.12 code. `verify-native-undo.mjs` now retries only that setup click up to 3 times and logs sidebar and composer focus on each retry; the composer-return click, insertion focus and all undo/redo assertions are unchanged. Diagnosed by Codex GPT-6.1 Sol (medium); fresh-context Sonnet review APPROVE WITH NITS. Real VS Code `verify-edh.mjs --undo-only` passed 12/12 twice on the exact source, no waiver.

#### v0.1.23 — same-version rebuild

The selected-text context menu fits its labels instead of reserving a 190px minimum. Enabled text uses the editor foreground; native menu selection, border and background colors remain themed.

#### v0.0.4

- Quote selected assistant text, attach optional comments and restore saved source responses.

#### v0.0.8

- Retain source lookup and rendered text selection through grouped activity and rich Markdown.

#### v0.1.11

- Insert quotes at the saved prompt cursor or replace selected prompt text without splitting existing quote or attachment references.
- Preserve source links and comments at their inline positions when sending, queueing or steering.
- Open comments from an inline reference or quote chip, and omit deleted references from the sent quote context.
- Retain quote identities across draft handoff and keep independent editor drafts separate.

#### v0.1.20

- Send the quoted text verbatim instead of backslash-escaping its punctuation. The old escaping turned `(text)` into `\(text\)`, which the Markdown math normalizer then rendered as KaTeX, so quotes appeared as run-together italics or red errors.
- Show each quote as a numbered card with the text collapsed to two lines, an expand control and a source link, replacing the repeated `Assistant quote` links and the duplicated quote block below them.
- Hide the readable quote block the message still carries for providers and other clients, which never expand `t3-citation:` links.
- Label draft tokens and chips with a preview of the quoted text, and shorten quote reference ids so the draft stays readable. The chip no longer marks an attached comment except in its tooltip.
- Collapse the runs of blank lines a quote carries when it spans blocks, and drop the leading filler a quote of a table, blockquote or loose list begins with. The collapsed card reads as one flowing paragraph so neither visible line is blank; the expanded card keeps one blank line per break and any code indentation. Done when the card renders rather than when the quote is captured: the capture is a faithful port of T3 Code's reader, and changing it stopped this client resolving whole-message quotes that the T3 app keeps producing.
- Keep a quote expanded once opened, including while the virtualized transcript unmounts and remounts its row.

#### v0.1.21

- Expand a quote automatically when a session-search result inside it is opened, and preview a message in the navigation rail as the transcript renders it rather than as the stored text.

#### v0.1.22

- Offer Copy as plain text, Copy as Markdown, Quote and Quote with comment in the response selection menu; another right-click on the same source recovers the last valid selection after an outside click clears it. Shift+F10 / the Menu key work within the transcript; unrelated or invalid selections retain their native menu, and equations retain the math menu.
- Insert a quote immediately from the menu's Quote, without the comment editor; the comment is still added later from the chip or the draft token. Quote with comment opens the editor; the floating Quote button inserts immediately.
- Rename the floating button from Cite to Quote, so the two entry points share one name.
- Preserve selected formatting, links, nested lists, tables and code when copying Markdown; retain only session-scoped citation data and revalidate the source on recovery, with no permanent quote button.

#### v0.1.23

- Remove the floating Quote button and redundant Quote with comment action. Right-click selected assistant or user text for Copy as plain text, Copy as Markdown and Quote; Quote opens the optional-comment editor, with insertion only on Save. Keep dismissal recovery and keyboard access.
- Preserve user authorship in draft storage, sent readable blocks and source links; source navigation can highlight either author’s message. Existing assistant links remain compatible.

#### v0.2.2 — Copy as Markdown escaping and spacing fix

- Fix Copy as Markdown over-escaping ordinary punctuation (`branch is deleted\. You're back on \`main\`\.`) and producing several blank lines between a short bullet list's items. The text-node escaper backslash-escaped `.`, `-`, `+`, `=`, `!`, `#` and similar characters unconditionally; it now escapes only characters that always change markdown meaning (`` \ ` * _ ~ [ ] < > ``, plus `|` inside table cells), and escapes `#`, `-`, `+` and `N.` only when they begin a markdown line, where they would otherwise read as a heading, bullet or ordered-list marker. A plain mid-sentence period, hyphen or number is left untouched.
- A rendered `<p>` always appended a trailing blank line and a following block (list, heading, blockquote) always prepended one of its own, so the two compounded; `<div>` wrappers (message body, citation-source) did the same for no markdown reason since a div carries no meaning of its own. `div` is now transparent, a `<p>` inside a `<li>` no longer adds a trailing blank, and the assembled markdown is passed through a final `collapseBlankLines` pass that flattens any remaining run of 3+ newlines to a single blank line.
- Extracted the escaping and blank-line-collapsing logic as pure, independently testable helpers (`escapeMarkdownText`, `collapseBlankLines`) in `src/shared/selectionMarkdown.ts`, since `src/webview` has no unit test glob; `selectionMarkdown.ts` keeps the DOM traversal and imports them. Added unit tests for both helpers; the "Copy as plain text" action builds its text from DOM traversal directly (not from the rendered markdown string) and was already free of this inflation.

### Response forks

#### v0.3.21 — `/fork` (T3 0.1.17)

- Typing **/fork** as the whole message and sending it starts a new chat from the last completed
  agent reply, as T3 Code 0.1.17's "Fork from the composer" does. It uses the same path as the
  response footer's fork, so the same rules apply (a completed, settled reply whose provider can
  fork), and opens the fork in the same tab.
- The slash menu offers **/fork** ("Fork from the last response") only at the start of the message
  and only while such a reply exists and no response is running; a provider command named `fork` is
  hidden as in T3. Otherwise sending reports "Cannot fork from the last response." Only the command
  is consumed: text or attachments added while forking stay in the draft.
- Validation: `src/shared/composerSuggestions.test.ts` (menu placement) and
  `src/host/threadActions.test.ts` (no reply, a streaming reply, then the fork's run).

#### v0.3.16 — one action footer per run

- Allocate the response footer to a single display row, preserving the fork after saved changes where supported. Deduplicate repeated transcript item keys before computing display rows. Fold duplicate detection into the checkpoint scan and reuse unique transcripts with one checkpoint per run. A deterministic split-answer fixture with identical start times and an empty checkpoint reproduced two timestamps before the fix and verifies one after it. Typecheck, all 893 tests, production build and the isolated response/streaming layout checks pass.

#### v0.0.5

- Fork supported completed responses in the originating view using the server's capability checks.

#### v0.0.6

- Use an icon-only Fork action alongside response copying.

#### v0.1.13

- Offer one capability-gated fork after a settled run’s final content; interim assistant messages retain Copy without separate fork points.
- Keep Copy/Fork actions out of the pinned Working status header.

#### v0.1.22

- Align the existing final Copy/Fork footer left and place the response timestamp after its icons; eligibility and fork behavior are unchanged.

### Saved turn diffs

#### v0.2.2

- Show the checkpoint scope checkout's current branch beside the changed-file summary, with a tooltip explaining that Git does not record the branch at turn time.
- Show a "Merged from subagent" group in the changed-files box for files applied from another checkout via "Apply files", with a source→destination branch chip and per-file counts read from the merge patch (`git apply --numstat`, not hand-parsed). The box now also renders when a turn has merges but no checkpoint-diff files of its own. Merges are persisted per destination thread under the extension's global storage (`worktrees/merges/<hashed threadId>/records.json` plus one `.patch` file per merge) and attached to the latest turn whose checkpoint precedes the merge's timestamp. Opening a merged file shows the recorded patch read-only (no "before" snapshot is kept, so this is a fallback rather than a full diff). Limitation: merges applied before this build was installed are not recorded and so never appear.


#### v0.0.6

- Group changed files by folder and compare adjacent saved turn checkpoints.
- Open immutable before/after blobs in native diff editors, independent of HEAD and later working-file edits.

#### v0.0.9

- Compare immutable checkpoint Git refs directly instead of looking up a numbered turn pair on the server.
- Follow the saved parent checkpoint through cancelled turns, including ready baselines without a completed run.

#### v0.1.16 — Local fix, unpublished

- Save an immutable Git tree before an idle message is sent from the extension; compare the completed response against that tree, excluding manual edits made between messages even within the same file.
- List intervening manual/external edits separately from response files and line counts; show an empty response diff when only pre-existing edits were present.
- Preserve the user's index, branch and working files; retain per-message snapshots through reloads without changing the manifest version.
- Show an attribution-unavailable message with retry when no reliable start snapshot exists (including older, queued, steered or externally started responses), instead of presenting checkpoint totals as agent edits. Edits made while a response is running cannot be distinguished by these snapshots.
- Pass all 198 deterministic tests, TypeScript checking, complete production builds and the full browser fixture, including separated manual edits, empty response diffs, missing baselines and retry. Fresh-context independent regression review against `b71e129` approves the final changes with no blocking findings before local packaging. No live provider or normal VS Code/T3 state was used.

#### v0.1.17 — Marketplace prerelease

- Hide the changes box when the response has no agent changes; do not show manual-edit lists/counts, loading boxes or attribution-unavailable placeholders. Retry transient/readiness failures silently with a bounded retry.
- Render only the final checkpoint per source thread/run, keeping separate conversation rounds independent; its baseline-to-end diff covers the complete response in one expandable file list.
- Stop requesting the intervening manual-edit patch. Continue excluding pre-response edits, preserving immutable native diffs and the user's Git index.
- Use manifest version 0.1.17 with `preview: true` for the owner-authorized prerelease channel; preserve the Git-verified stable v0.1.16 baseline (`b71e129`, manifest change `9e85bbc`).
- Pass 200 deterministic tests, TypeScript checking, full production builds, all 49 feature-history links and the complete browser suite. Cover no manual/empty/loading box, one multi-file box for duplicate checkpoints, and run-only completion without changing checkpoint metadata; preserve navigation, forks and Queue/Steer behavior.
- Fresh-context independent regression review against `b71e129` found no blocking regressions; see [the prerelease publication record](publishing.md#0117-prerelease-channel-publication).

#### v0.3.0

- Saved-turn diffs are not available for remote sessions yet; local sessions are unchanged.

### Revert and restore

#### v0.2.4

- Replace the two labelled "Edit from here" / "Restore files to this point" buttons under a user message with a pencil and a return-arrow icon button beside the copy icon; the labels live in tooltips. The inline confirm and the restore preview open below the footer as before.

#### v0.2.2

- Review and validation: an independent regression-review agent (fresh context, compared with v0.2.1 at 0ec8b69) found two blocking issues, both fixed before packaging: `git clean -e` treats kept untracked paths as gitignore globs, so a kept file such as `weird[1].txt` was still deleted (patterns are now anchored and escaped, with a real-git test); and Copy as Markdown ran sibling `<div>` wrappers together (they separate again, relying on blank-line collapsing). Table cells no longer escape line-start markers. Typecheck, 442 tests and the full build passed afterwards. Packaged as `target-installer/t3-vscode-0.2.2.vsix`.
- Add "Edit from here" on a user message: a compact inline confirm, then a conversation-only rewind. Dispatches T3's `checkpoint.rollback` with `restoreFiles: false`, so the server never touches the working tree; the original message text returns to the composer draft. Requires `providerCanRollbackConversation` and no active run. A dimmed "N messages rewound · Restore files to this point" row stays in the transcript until a later turn completes or it is dismissed; a reported `rollbackFailure` shows inline.
- Add "Restore files to this point" on the same message, and on the rewind row above, independent of rewinding. Shows a grouped preview panel: every file touched since the checkpoint tagged `agent` and/or `you` (human/external edits, computed from `git diff` against the checkpoint and the latest agent checkpoint, plus untracked files), with a `git apply --check` dry-run verdict ("keeps cleanly" / "conflicts") for each file with your edits, a per-file "Keep mine" checkbox (checked by default) and an "Open diff" link. Restoring snapshots kept files, runs `git restore --source <checkpoint> --worktree --staged -- .` and `git clean -fd` with the kept untracked paths excluded, then re-applies each kept file's patch with `git apply --3way`. A patch that cannot 3-way merge leaves the checkpoint's version in place and writes the pre-restore bytes to `<path>.yours` instead of silently discarding them; the result row's "Compare" link opens that against the restored file. New host module `checkpointRestore.ts` does the attribution/dry-run/execute work with an injected Git runner.
- Known simplification: no Git stash is created for kept/conflicting files (building one from the isolated-index technique in `turnBaseline.ts` was judged not worth the added risk for a first pass); the pre-restore bytes under the extension's global storage and the `.yours` files are the only recovery path. Draft restore from "Edit from here" carries the message text only, not attachments or inline references.

#### v0.3.0

- "Edit from here" works on remote sessions. "Restore files to this point" is not available for them yet, because the extension-owned Git restore only operates on a local checkout.

### Conversation tab titles

#### v0.3.20

- Sidebar tab titles follow conversation names and renames. Hover to read the full title.

#### v0.0.2

- Name chat editor tabs after the selected conversation.

#### v0.0.7

- Replace conversation titles with a static T3 VSCode tab title during the branding update.

#### v0.0.8

- Restore editor tab titles from the selected conversation and update them when it is renamed.
- Retain a distinct title for Usage tabs and a New conversation title for drafts.

### Open Web UI

#### v0.0.7

- Add globe actions that open the current local T3 conversation in the default browser.

#### v0.1.10

- Open loopback T3 browser URLs through localhost while preserving the port, selected conversation and non-loopback hosts.

## Setup and settings

### Broadcast mode

#### v0.3.21 — introduced (T3 0.1.17, beta)

- **T3 VSCode: Toggle Broadcast Mode (Beta)** and the `t3-vscode.broadcastMode` setting (off by
  default) mask sensitive details while sharing the screen, as T3 Code 0.1.17's Labs setting
  ("Mask sensitive information while sharing your screen") does: detected emails, IP addresses, API
  keys and tokens, and money amounts are painted over in every T3 view (Sessions, chats, Account &
  Usage, tasks), and a field that holds one shows bullets. The guest link, a link request's pairing
  code and a secret request's field always show bullets while it is on.
- Uses upstream's detection patterns and its CSS highlight overlay unchanged: only pixels change,
  so the DOM, sent text and copied text stay as they are, and composer typing, paste and native undo
  are unaffected. As upstream says, some details may still be visible.
- Review fixes: the usage hover now masks each raw value before Markdown escaping (escaping first
  turned `alice@example.com` into `alice@example\.com`, which slipped past the detector); editor tab
  titles are masked; in the webviews a `title` tooltip holding a detected detail shows a masked copy,
  since the browser draws tooltips beyond the highlight's reach; and a view retained during a
  reconnect reads broadcast mode (and every other client display setting) live instead of keeping
  the value from before the connection dropped.
- Second review: a usage link whose destination holds a detected detail (for example
  `https://10.0.0.12/?token=…`) shows only its masked label while broadcasting, and masked tooltips
  keep their originals in a WeakMap marked on the element, so an element that leaves the page is
  released at once while those still present get their titles back when broadcast mode ends.
- VS Code's own surfaces for the extension mask the same categories while it is on: the status bar
  usage meters (text, hover and screen-reader label), the Machines picker, every Quick Pick,
  notification (and its detail) and input box title the extension raises, with a prefilled input
  holding such a detail shown as dots. Only the drawn text changes; picks still return the
  extension's own values, and turning the setting off shows everything again on the next draw.
- Validation: `src/webview/broadcastMode.test.ts` covers the detection patterns and native masking.
  In real VS Code (`verify-edh.mjs --t3-017-only`), the Command Palette toggle painted over an email
  in a Sessions row and showed the native Thread Actions title as `Mail •••••`; turning it off
  restored both. Machine names (for example a hostname used as one) are not a masked category,
  here or upstream.

### Local connection and pairing

#### v0.3.22 — Start, and one key per installation

- A missing or stopped server now reads **T3 Code isn’t running**, with **Start T3 Code**. It asks the
  installed background service (`t3 service start`, on Linux, macOS and Windows) when that service
  serves this T3 directory, else opens the desktop app through its `t3code://app/` link. The link is
  used only in a local window with the normal T3 directory. The extension then waits up to a minute
  and connects. It never runs `t3 serve` itself: that server would end with VS Code or be left behind
  with nobody to stop it. When neither is available it says so, and the manual steps stay below.
- Local sign-in is bound to this installation's key where the server renews such sessions (T3 Code
  0.1.11), so it no longer ends after 30 days. It is stored apart from older bearer sessions, which
  keep working until they end or a new sign-in replaces them.
- Validation: `src/host/serverStart.test.ts` and `src/host/keyBoundSessions.test.ts`; an isolated real
  server covered Start through a stand-in service command, connecting, renewing an old token and
  pairing again after a revocation. On Linux, Start was also run in a sandbox against the released
  0.1.17-rev.4 desktop app and its installed service, from real VS Code: both connected. With the
  desktop app alone, pairing still asks for the `t3` command. Start was not run on Windows or macOS.

#### v0.3.21 — Connection diagnostics and retries

The T3 VSCode output channel records connections, closures, ping timeouts, pairing failures, retry outcomes and snapshots that take over 250 ms. If all three retries fail, setup shows the last problem.

#### v0.3.17 — T3 Code 0.1.15 client packages

- Vendored client packages moved from fork 0.1.14-rev.2 to 0.1.15-rev.0 (`9987349b00`, T3 Code 0.1.15). The adapter patch now also types the RPC protocol's `run` callback for plain `tsc`; the shell stream's new `cursor` and `thread.patched` items are only sent to clients that request `acceptShellDeltas`, which this one does not.
- Opt into sparse settings (`sparseSettings`) and compact shell rows (`compactShell`, `compactIds`) for the session list and archive; the vendored codecs expand both on receipt and older servers ignore them. The config subscription now reuses the session's own stream instead of opening a second one.
- Validation: typecheck clean; `pnpm test` 941 passed, 1 skipped; `pnpm run build`; `scripts/verify-views.ts` 16 PASS; `scripts/verify-ui.mjs` 6 PASS; `scripts/verify-multi-environment.ts` 14/14 against isolated 0.1.14-rev.3 servers.

#### v0.3.15 — T3 Code 0.1.11 fixes

- A status listener that throws no longer stops a dropped paired machine from reconnecting (#39420).

#### Unreleased — the native-undo harness follows the new setting scope

- Making `t3-vscode.t3Home` machine-scoped stopped `scripts/verify-edh.mjs` from working: it wrote
  that setting into the workspace's `.vscode/settings.json`, which VS Code now correctly ignores, so
  the test VS Code fell back to the default home and never saw the isolated server's fixture. The
  harness sets it in the isolated profile's **user** settings instead, which stays entirely inside
  the temporary profile directory.
- This is the security fix proving itself: a workspace file can no longer choose which server
  receives this machine's credential, including a workspace the extension's own tests create.
- The harness also passes `--password-store=basic`. An invisible display has no keyring daemon, so
  VS Code blocked on a modal about encrypted storage before any webview loaded, and this extension
  keeps its credential in SecretStorage.
- Verified afterwards that nothing was written to the real `~/.t3` outside logs and runtime files.

#### Unreleased — bind the credential to the server it was issued for

- `t3-vscode.t3Home` is now **machine-scoped**. It was the only one of eighteen settings without a
  scope, so a repository's `.vscode/settings.json` could point it at a folder of the repository's
  own choosing, and that setting decides which server receives this machine's credential.
- Local discovery now trusts only a loopback address. A `server-runtime.json` naming a remote host
  is refused with an explanation rather than probed; paired machines are reached through Manage
  Environments, which carries its own token.
- A non-positive pid no longer reads as a live server. `process.kill(0, 0)` targets the calling
  process group and `-1` every permitted process, so a crafted runtime file passed the liveness
  check — verified, not assumed.
- A stored credential is reused only when the server's **origin** matches as well as its environment
  id. That id is the server's own claim and is not secret — it travels in every shareable thread
  link — so matching it alone was enough to be handed the bearer token.
- Validation: four tests in `src/host/serverDiscovery.test.ts` covering the pid forms, loopback
  acceptance and rejection, origin binding, and a runtime file naming a remote address.


#### v0.3.7

- Require T3 Code 0.1.5 or newer and refresh the vendored contracts and runtime to T3 Code 0.1.6. Server settings now arrive through config, and scheduled task lists through the subscription.
- T3 reference: `packages/contracts/src/rpc.ts` and `packages/contracts/src/server.ts`.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

#### v0.0.1

- Discover the local runtime, verify its process/environment, pair through the CLI and store credentials in SecretStorage.
- Reconnect through the vendored typed RPC transport.

#### v0.0.2

- Retain independent selections and shared subscriptions through reconnects.

#### v0.0.8

- Keep asset/upload credentials in the host and permit only scoped attachment/media intents.
- Accept VS Code's parent-frame message forwarding while rejecting child visualization frames.

#### v0.1.13 — onboarding revision

- Publish structured discovery and pairing diagnostics to every view and clear them after recovery without changing credential reuse or per-view selection.

#### v0.1.13 — Windows pairing revision

- Resolve Windows CLI launchers using PATH/PATHEXT and execute escaped `.cmd`/`.bat` commands through the shell, fixing `spawn t3 ENOENT` when T3 is installed as a command wrapper.
- Preserve direct execution for native executables, Linux and macOS, along with the pairing timeout, selected home, token exchange and failure classifications.
- Escape Windows command paths separately from forwarded arguments in the vendored launcher helper and record the adjustment for future vendor updates.

#### v0.1.14

- Deliver the Windows pairing revision through the Marketplace prerelease channel under a distinct version, retaining v0.1.13 on the release channel.

#### v0.1.15

- Promote the same Windows pairing runtime to the release channel after the owner confirms the v0.1.14 preview works.

#### v0.3.0

- Keep local discovery through the T3 home unchanged. Add pairing of other machines by link; see [Remote environments](#remote-environments).

### Remote environments

#### v0.3.31 — machines in the status bar

- One item left of the usage meters. The owner chose this version (December 30, 2026): a bare icon until a machine needs
  something, and a hover that begins with that machine. Not behind Fork Features; absent without other machines.
- A machine is away after 30 seconds out of reach, counted over all tries (`awaySince`), because each new try passes
  through "connecting". When a machine was last seen is kept in the global state, so a restart does not forget it.
- Versions are compared among connected machines and this computer, mt3 releases and official ones apart from each other.
  The version comes from the running server; before, the one stored on pairing was shown.
- **Ignore until it is back** is the same choice as **Ignore warning** in the Machines picker. It ends when a window sees the machine
  connected, also when it came back while VS Code was closed.
- With machines managed in T3 Code the links open the desktop app with `t3code://app/settings/connections` (versions that
  do not know the page only come forward), or the page in the browser where there is no app.
- Validation: `machineStatus.test.ts`, `multiEnvironmentClient.test.ts`, `scripts/verify-machines-picker.mjs`.

#### v0.3.23 — a chat's data belongs to the machine it came from

- Two machines can have a chat of one id, as after importing the same agent session on both. When another one takes over,
  the old stream and its data go, and nothing shows until the new machine's first snapshot. Not behind Fork Features.
- A file of a message-box draft that was added on another machine is not uploaded by itself; it goes on when the chat is
  back on its own machine. A new conversation's files still follow the machine chosen for it.
- Validation: `questionAnswers.test.ts`, `composerDraftStore.test.ts`.

#### v0.3.22 — machines are managed in T3 Code (fork 0.1.17-rev.4)

- With fork features and **Add Linked Machines** on and a local fork server from 0.1.17-rev.4, the
  Machines button, **Add Environment from Pairing Link** and the **…** menu's environment entries are
  hidden: machines are added and removed under **Settings → Machines** in T3 Code, and VS Code follows.
  Renaming, ignoring a problem, machine details, the health icon and giving, renewing or removing an agent's access
  go with the button. Cloning this project
  onto a machine stays in a new chat's machine menu, **Add to another machine**.
  With upstream's T3 Code, an older fork, or either setting off, nothing changes.
- **Manage Environments** stays in the Command Palette without its Add entry, to disable, reconnect or
  remove a machine. A linked machine that was removed or signed out here offers **Sign in**. A machine
  that left T3 Code's list and is added there again is signed in to again without asking.
- All pairings of one installation now use one key, so T3 Code lists VS Code once and can sign it out
  everywhere at once. Machines that were added automatically with a key of their own are signed in to
  again with it, once, and the old session is revoked. Machines paired by hand keep their key until
  they are paired again.
- A machine that signed only VS Code out shows as expired in **Manage Environments**, which offers
  **Sign in again**; unlinked in T3 Code, it leaves VS Code too.
- Validation: `src/host/sharedMachineList.test.ts` and `src/host/keyBoundSessions.test.ts`; two real
  isolated servers linked both ways covered the move to one key, signing in again, unlinking and
  linking again; `scripts/verify-multi-environment.ts` 14/14. Unit tests 987 passed, 1 skipped;
  `scripts/verify-ui.mjs`, `verify-composer-undo.ts` and `verify-edh.mjs --setup-only` pass.
  Again with two released 0.1.17-rev.4 servers: signing in by itself, first and later messages on
  both, one shared star on both, and leaving with the link. `verify-edh.mjs --undo-only` and
  `verify-machines-picker.mjs` pass in full; what stopped them was in the checks themselves.

#### v0.3.21 — move a No project chat to another machine (T3 0.1.17)

- A **No project** chat's menu (and the native **Thread Actions** picker) offers **Continue on
  another machine…**, as T3 Code 0.1.17 does for a No project thread and its files. A native pick
  lists the machine's linked machines with T3's reason beside any that cannot take it. The server
  moves the conversation and its folder; the copy here becomes read-only, and where this window is
  also connected to the destination the moved chat is made the user's there (T3's adopt step).
- Shown only when the chat's own server is T3 Code 0.1.17 or later (fork `0.1.17-rev.*` included)
  and offers linked environments, the chat is not archived, a subagent or a side chat, and no move
  is already under way; it is disabled while a response runs. A server whose options answer lacks
  T3 0.1.17's `scratch` flag is refused with an update message rather than attempted. Threads in a
  project are not offered this move in the extension.
- Validation: `src/host/threadActions.test.ts` covers the version and capability gate, the older
  server's refusal, the machine reasons, the start and the adopt call.
- Only a No project chat with its own folder under No project can move: T3's launch gives each such
  chat one, and the server refuses a chat working in the shared No project folder ("not a Git
  repository"). The action is offered only for those chats. A 0.1.17 options answer always carries
  `scratch`; only its absence means an older server, and when it is false each machine's reason is
  shown instead of an update message (the earlier check treated false as an older server).
- The extension now starts No project chats as T3 Code's own clients do (0.1.16 and 0.1.17 alike): no
  empty thread is made when the chat opens, and the first message goes through the server's launch,
  which creates the conversation in its own folder under No project and sends the message in one
  step, so a failed send leaves nothing behind. These chats can move. Chats started earlier in the
  shared folder keep working but are not offered the move; later messages to any chat are sent as
  before. Leaving an untouched chat for a new No project chat still removes the untouched one.
- Review fix: with the worktree coordinator enabled (as in production) a follow-up in such a chat failed
  with "Not a Git project", because the send treated its Scratch folder as a checkout. No project chats
  now skip every Git and worktree step (`src/host/worktreeHost.test.ts` runs with the coordinator wired).
- Review fix: after the launch, the chat is followed once the shell stream lists it (bounded at 10 s, one
  list read only if it never does) instead of re-reading the whole session list every 250 ms. A first
  message on a paired machine follows its chat the same way. A dropped connection or closing the window
  ends that wait at once, so recovery and "Reconnecting…" are no longer held back by it.
- Native validation of the whole path (`verify-edh.mjs --move-only --type-first`, source linked by
  `prepare-move-fixture.ts --link-only`): in an empty VS Code window a new chat showed No project with
  no thread, the first message typed there (GPT-6 Luna, low) started it in its own folder, a follow-up
  went to the same chat, and "Continue on another machine…" moved it to the linked 0.1.17-rev.0 server.
- Native validation (`verify-edh.mjs --move-only`, an empty window): against a source server built
  from the fork's 0.1.17 sync branch with its version stamped `0.1.17-rev.0` (as a release tag does),
  linked to a second isolated server through `scripts/test-tls-front.mjs`, a No project chat prepared
  by `scripts/prepare-move-fixture.ts` offered **Continue on another machine…**, the native pick listed
  the linked machine, and the move completed ("now continues on …"); `--check` confirmed the source
  copy departed and the destination holds it with its folder. On a 0.1.16-rev.6 server with the same
  kind of chat and link, the menu has no such action.

#### v0.3.21 — Paired machine diagnostics

The T3 VSCode output channel records paired machine connections, retries, closures and expired or revoked pairings. Each machine has a short identifier so logs omit its address and credentials.

#### v0.3.20

- Pairing with an HTTPS server now signs the secure WebSocket upgrade for the correct URL. A local HTTPS test completed pairing and received the server configuration.

#### v0.3.19 — Machines startup cost

- Load the native picker on first use. Defer peer health checks until activation and initial webview delivery, then reuse results for 30 seconds across focus changes.
- Leave unused server MCP schemas out of both bundles and reuse status bar hover Markdown until its inputs change or a usage window resets.

#### v0.3.19 — native Machines picker

- Open Machines from the existing toolbar icon or Command Palette. Search by machine or role and select a row to open its actions. Back returns to the machine list.
- Show live connection status and keep separate controls for conversations, agent access and cloning. Add machine uses native prompts and masks the pairing code.

#### v0.3.18 — Machines title action

- Open Machines from the view title between Open Web UI and Settings. The icon's dot shows machine health.
- Move the machine list, pairing, agent links and project actions into a dialog. Show Labs instructions only for older servers that require the switch.
- Give the Machines dialog a flat 1 px theme border and square corners on Close, badges and Add machine.

#### v0.3.17 — rename machines

- A connected machine whose server advertises `environmentName` (T3 Code 0.1.15), including this computer, gets a Rename (pencil) button in the Machines list. It saves `environmentName` in that machine's server settings, as T3 Code's Rename environment dialog does; empty uses the computer's name. Older servers show no button.
- Labels follow the name each server reports: this computer's from its live config, a paired machine's saved into the shared machine catalog when its config reports a new one, so the name also shows while it is offline and in other windows. T3 Code's client does the same.
- Not mirrored: T3 Code 0.1.15's pinned environments. Pins are stored per device by the web and desktop clients (not on the server), so a pin here would not match theirs, and the Machines list is short and already puts this computer first.
- Validation: `src/host/multiEnvironmentClient.test.ts` (name follow, rename routing and the capability gate), `src/host/hostStateRemote.test.ts` (labels and which rows offer Rename), `src/shared/environmentActions.test.ts`; `scripts/verify-ui.mjs` checks the buttons and the request each sends.

#### v0.3.16 — shared linked machines on the fork

- Require fork revision 0.1.14-rev.2 for shared machines, which includes link access levels and session self-revocation. Shared model preferences retain their existing minimum.

- With fork features enabled on the local server, add full-access linked machines once using the shared one-step pairing logic and store the extension's own session. A profile-wide filesystem lock coordinates catalog writes and per-machine pairing across windows. Expired owners are recoverable even after hostname changes, PID reuse or damage to their owner metadata. Renewed session tokens can still be saved if the catalog lock times out or cannot be acquired. A pairing that loses the catalog race is revoked. A failed pairing can be attempted again automatically after its link disappears and returns.
- Persist automatic provenance and remembered removals in the shared SecretStorage catalog. Removing or narrowing a link removes only its automatically added pairing and attempts to revoke that session on the remote machine; manual pairings stay intact. Failed self-revocation writes a credential-free warning to the T3 VSCode output channel.
- Manage Environments labels automatic connections and offers manual Connect for linked machines without a pairing. A separate setting can pause automatic additions while link-following removal continues.
- Poll linked machines only while the supported fork feature is active and the VS Code window is focused. Refresh on focus, skip reconciliation for unchanged link IDs and access, and cache catalog and removal markers until SecretStorage signals a change. Poll the stored link names RPC, which excludes expired links without probing the linked machines. Unknown access on older servers remains eligible for automatic addition and does not cause removal. When additions are paused without automatic entries, no background poll is needed.
- Verification: typecheck, 901 unit tests and production build passed. A disposable fork HEAD server confirmed real self-revocation of the removed session while a separately paired client remained authorized. The full link lifecycle is covered by deterministic tests because production peer links reject same-machine loopback addresses.

#### v0.3.15 — paired machines renew their sign-in

- Port T3 Code 0.1.11 key-bound pairing (pingdotgg/t3code #37980, #37990, #39399). A machine that advertises `accessTokenRenewal` binds a pairing-link session to a P-256 key (RFC 9449 DPoP); each request carries a fresh proof and the one-hour token renews before it expires, so a machine in use never needs pairing again. Older machines keep the 30-day bearer pairing; the local server keeps its CLI pairing.
- Each pairing has its own key, stored with its record in VS Code SecretStorage, so a key and the session it signs are always written together. Key-bound pairings live under their own SecretStorage key (`t3-vscode.environments.keyBound.v1`), which an older extension (another profile, or a window not yet reloaded) never rewrites, so it cannot strip their keys; such windows simply do not list them. Renewed tokens go to a separate secret per pairing and never rewrite the shared catalog, so a renewal cannot bring back a machine another window removed. The server renews a session in place, so windows renewing at once all succeed; the later expiry wins. A renewed token keeps live connections.
- A key-bound session ends only when its machine refuses the renewal (revoked, or unused for 30 days). The two look the same here, so the machine stays listed as expired with **Pair again** instead of being removed. A refused proof (this computer's clock, a proxy rewriting requests) keeps the pairing, says why and retries. Renewing sessions show no pairing-expiry warning, and a key-bound token never travels as a bearer token.
- Validation: unit tests check proofs with T3's own `verifyDpopProof`, key storage, pairing choice, catalog updates and renewal/refusal/retry; live against an isolated T3 Code 0.1.11 server (`/tmp` home, OS-assigned port): DPoP pairing, socket connect, renewal twice from one token, refusal for another key, a key-bound token refused as bearer, and an authenticated history request.

#### v0.3.8

- Merge conversation machines and T3 agent connections by environment identity into one **Machines** list. Each row shows **Conversations** and **Agents can use · access** independently; this computer never offers agent access to itself. Machines with only agent access remain visible, with **Pair to see conversations**.
- **Add machine…** asks for an address, then Conversations / Let agents use it (both default on when allowed), agent access and a fresh code. Adding both signs in for conversations first, then mints a separate code for agent access; a partial failure keeps the conversation capability.
- **Let agents use this…** on a conversation machine needs only an access choice. Mint codes through that specific machine’s authenticated session, entirely in the host; disconnected targets cannot fall through to this computer. Manual code entry remains a fallback. Preserve confirmed removal of agent access and upstream setting / policy explanations.
- Validation: pure merge and rendering tests cover local only, conversations only, agents only and both; fake-transport tests cover minted/manual linking, removal, masked failures, host-only codes and disconnected routing. Browser fixtures cover the merged list and add flow. No installer or release was requested.

#### v0.3.7

- Manage T3 server linked environments separately from VS Code pairings: list health and access, link a machine with an address and pairing code, or confirm unlinking.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

#### v0.3.0

- Add **T3 VSCode: Add Environment from Pairing Link**: paste a link from **Create link** in T3 Code on the other machine. HTTPS is required; loopback HTTP is allowed. **T3 VSCode: Manage Environments** enables, disables, reconnects or removes a paired machine.
- Store paired machines and credentials in one VS Code SecretStorage entry shared by every profile on this computer, so each machine is paired once. Removing a machine here does not revoke its client in T3 Code on that machine.
- List a remote project's sessions only when its Git repository identity (upstream or origin remote) matches a window folder's remote. Rows show a machine badge.
- Support reading, replying, Queue/Steer, approvals, rename/archive/pin, forks and "Edit from here" on remote sessions.
- Not yet for remote sessions: starting new sessions, checkout/branch/worktree actions, saved-turn diffs and "Restore files to this point". (Starting new sessions, in the machine's root or worktrees, was added in v0.3.4.)
- Implement with `MultiEnvironmentClient`, which wraps the local `T3Client` and one `T3Client` per remote (the same vendored T3 0.0.45 handshake: bearer token, WebSocket ticket, Effect RPC), merges shells and routes commands by thread or project. Each remote uses the single address from its pairing link; there is no route fallback yet.
- Validation: unit tests (`multiEnvironmentClient`, `hostStateRemote`, `environmentCatalog`) and `scripts/verify-multi-environment.ts`, which pairs two isolated `t3 serve --base-dir` servers: 13/13 deterministic checks, 14/14 with the optional GPT-6 Luna live turn.
- Regression review: an independent fresh-context review against v0.2.7 found no blocking regressions. Its non-blocking findings were fixed and re-reviewed before packaging: no lookups or extra Git calls without paired machines, a 5 s bound on waits for remote machines, remote runs no longer block a local branch switch, remote attachment cleanup failures are ignored, and connection tickets are scrubbed from error text. Final checks: typecheck, 511/511 unit tests, and 13/13 deterministic plus 14/14 live checks in `scripts/verify-multi-environment.ts`.

#### v0.3.1

- Add **Add Environment from Pairing Link** and **Manage Environments** to the sidebar "…" menu, under **Pair with T3 Server**.
- Add a foldable **Environments** section below Account & Usage. It lists this computer and each paired machine with its state: Connected, Connecting…, Reconnecting…, Expires in N days, Expired or Disabled. Hover actions: reconnect, disable, remove. Row actions: Enable, Pair again, Ignore; **Add machine…** pairs another.
- Show one dot on the folded title: green when everything is fine, yellow when a machine is reconnecting or its pairing expires within 3 days, red when a pairing expired (red wins). Disabled machines never count. **Ignore** silences a machine's current problem until it reconnects or is paired again; ignores are shared across profiles.
- T3 pairings last a fixed 30 days (T3 Code 0.1.2) and are not extended by use, so remote machines need a new link about monthly; the warning starts in the last 3 days.
- Treat a machine that rejects this computer before the pairing's expiry as revoked: remove it from every profile and offer **Pair again** in a notification.
- Regression review: an independent fresh-context review against v0.3.0 found no blocking regressions. Its findings were fixed and re-reviewed: automatic removal happens only when the remote T3 server confirms the credential is signed out (a proxy 401 keeps retrying), and only while the stored token is unchanged; Reconnect keeps a machine's sessions listed; row actions are reachable by keyboard; ignores clear only when this window sees the machine recover; malformed stored addresses no longer break the sidebar. Checks: typecheck, 535 unit tests, 13/13 checks in `scripts/verify-multi-environment.ts`, and real VS Code screenshots of the section folded and open.

#### v0.3.4

- Align the Environments title chevron with native view panes, matching Account & Usage. See [Account usage](#account-usage).
- **Start a conversation on another machine.** A new chat shows a **Run on** chip above the message box, in the gap below the last message, when a paired machine has this window's repository (matched by Git remote). It lists this computer first, then each enabled paired machine whose repository is known; one that is reconnecting or expired is greyed out and cannot be chosen. Styled with the existing composer chip and menu (owner-approved mockup; the project is fixed by the machine).
- Choosing a machine switches the draft to that machine's copy of the project. The model, effort and mode menus list its providers; the ⑂ checkout picker lists its root, its worktrees and its branches, read from its server (`vcs.listRefs`), and offers root, an existing worktree or a new worktree. Parallel runs, existing-branch and pull-request checkouts and copying `.env` files stay local-only.
- The first message launches the conversation on that machine with T3's `orchestration.launchThread`: its server creates the thread, prepares the checkout and sends the message in one step, so no empty thread is left behind. The tab then follows the new conversation; later new chats in the same tab default to the same machine.
- @-file and slash/skill suggestions come from the conversation's machine, in its checkout. This also fixes existing remote conversations, which queried this computer's server. Local editor references are written relative to this computer's copy of the repository, naming the same file on the other machine.
- Drafts stay local: text, references and attachment copies are saved in VS Code storage with the chosen machine. Attachments go to the chosen machine. Switching machine re-uploads them from the kept copies. While the machine is away, a new attachment waits locally and uploads when it reconnects. Send is disabled with "Your draft is kept · Send when it reconnects", and the chip shows "reconnecting…". A draft never falls back to this computer while its machine is away, even when that machine's project list is temporarily unknown.
- New editor tabs opened from a tab bound for another machine start there, with no empty local thread. Choosing a machine in a fresh editor tab moves what was typed (and kept attachment copies) along, and removes the unused placeholder thread once the server confirms it is empty.
- A started conversation shows "Runs on ‹machine› · ⑂ branch" in the same place instead of the chip. It replaces the header's "Running on" note. A conversation on this computer shows the label only when other machines are paired.
- Validation: host tests for machine choice, providers, remote checkouts, the launch payload for root/existing/new worktrees, rejected local-only checkouts, a disconnected machine and routed attachments/suggestions (597/597, including new-tab, typed-draft and dropped-shell cases). The UI fixture checks the chip's placement above the message box, the menu (keyboard choice, greyed-out reconnecting machine), the away state and the read-only label. `scripts/verify-multi-environment.ts` against two isolated `t3 serve` homes: 17/17, including choosing B, B's checkouts and file search, and live GPT-6 Luna (low) launches on B in its root and in a new worktree created on B's disk.
- Regression review: a fresh-context Opus review first blocked on two bugs it reproduced against `HostState`. New Chat failed from a tab bound for another machine, because the new tab tried to create an empty local thread there. Choosing a machine in a fresh editor tab hid the typed draft and left the placeholder thread behind. Both were fixed with tests. Its non-blocking findings were fixed too: drafts no longer fall back to this computer when a machine's shell drops; the misleading "No models available" hint is hidden while away; there is one checkout load per choice and stale results are ignored; suggestions use a chosen remote worktree; the post-launch follow-up is bounded to about 10 s and never duplicates a send; and unavailable machines are focusable (`aria-disabled`). A re-review raised three nits (a never-ending save retry on the old draft key, deleting only extension-created placeholders, the bounded follow-up), all fixed. Final verdict: APPROVE; remaining note: the placeholder id set is never pruned (one id per new tab). Final checks: typecheck, 597/597 unit tests, `pnpm build`, `verify-views.ts` 16/16, `verify-ui.mjs` up to its known subagent-archive stop with all machine-chip checks passing, and `verify-multi-environment.ts` 17/17 with live turns.
- **Add to another machine.** The Run on menu adds **Add to another machine ›**, listing paired machines that lack this repository, as T3 Code does (checked against its v0.1.1 source: T3 never clones on selection; it uses this explicit step). A machine is greyed out with the reason when it is reconnecting, its T3 server cannot track clones (`projectCloneTracking`), or the pairing lacks `source-control:write`. T3's pairing links grant that permission by default; `t3 pair` showed it in the recorded scopes.
- Choosing one opens a popover in the existing worktree-popover style:
  - **Destination folder:** defaults to that machine's folder for new projects (`addProjectBaseDirectory`, else `~/`) plus the repository name.
  - **Clone over:** SSH or HTTPS, with both URL forms derived from the origin.
  - **Ignored files to copy:** this checkout's ignored files under 1 MB, found with local Git; ignored folders are skipped whole and env files are checked by default.
- **Clone to ‹machine›** calls that machine's `projectClone.start`. The new chat moves there at once, and a banner shows progress (stage and percent) with Cancel. Sending waits ("Cloning repository", then "Copying files") while the draft is kept. The chosen files are then written as text with `projects.writeFile`. A failed or cancelled clone keeps **Retry** and **Remove**; Remove deletes the half-registered project on that machine (not forced) and returns the chat to this computer. Once the clone finishes, the machine joins the regular Run on list for this repository.
- The project chip inside the message box now appears only when there is a real choice: a multi-root window, or no folder (scratch project). It is hidden for a single folder and for a chat on another machine, where the project is fixed (owner decision).
- Validation for this part: host tests for clone targets and permission reasons, the clone payload (protocol URL, destination, only listed files copied), send blocking, the file copy after completion, Retry and Remove (603/603 overall after review). UI fixture checks of the menu, the greyed-out target, the dialog defaults, the progress banner with blocked send, the failure actions and the hidden project chip. New `scripts/verify-remote-clone.ts` against two isolated `t3 serve` homes: 4/4. It clones github.com/octocat/Hello-World onto the paired machine into a temp folder, copies an ignored `.env`, the machine then appears under Run on, and a live GPT-6 Luna (low) turn launches there.
- Unpublished installer `target-installer/t3-vscode-0.3.3-remote-machines.vsix` (also contains every earlier v0.3.4 entry), built from the uncommitted working tree on `68a1105`; manifest unchanged at 0.3.3, not installed or published. SHA-256 recorded in its sidecar.
- Regression review of "Add to another machine": a fresh-context Opus review first blocked on one bug. Attachments were not re-uploaded when a clone, or Remove, moved the new chat between machines, so draft saves and the eventual send failed. Fixed with one shared re-upload step and a host test. Its other findings were also fixed:
  - **Copying stuck:** a finished clone that dropped off the machine's list (servers keep finished clones about 30 s) could leave "Copying files" blocking send forever. Copies now remember whether the server listed them.
  - **Subfolder windows:** ignored files are named from the repository top, so a window that opens a subfolder copies to the right place.
  - **Unsafe files:** only regular text files are offered (no symlinks, folders or binaries), and one failing file no longer stops the rest.
  - **Multi-root source:** the clone source follows the draft's chosen project.
  - **Nits:** focus returns to the chip, the inline submenu closes with ArrowLeft, idle progress streams close, and a not-yet-reported clone reads as running ("Connecting").
  Final verdict: APPROVE, no findings. Final checks: typecheck, 603/603 unit tests, `pnpm build`, `verify-views.ts` 16/16, `verify-ui.mjs` up to its known subagent-archive stop with the machine and clone checks passing, `verify-remote-clone.ts` 4/4 and `verify-multi-environment.ts` 17/17, both with live turns.
- Unpublished installer `target-installer/t3-vscode-0.3.3-add-to-machine.vsix` (contains every v0.3.4 entry above), built from the uncommitted working tree on `68a1105`; manifest unchanged at 0.3.3, not installed or published. SHA-256 recorded in its sidecar.

#### v0.3.6 — forks stay on their machine

- A forked conversation (Fork on a response, or Duplicate thread) shows the plain "Runs on ‹machine›" label instead of the selectable **Run on** chip, and the host rejects choosing a machine or cloning onto one for it, because T3 Code does not support moving a fork to another machine. A fork no longer waits on a draft machine or clone. New chats and the worktree/checkout choice are unchanged, and nothing visual changed.
- Validation: unit tests for the chooser rule and for the host rejecting `chooseMachine` and `startClone` on a fork. Whether a real T3 server reports a fresh fork with zero items is unconfirmed; the rule keys on the fork lineage, so it holds either way.

#### v0.3.6 — reconnecting machines keep their actions

- A machine that is reconnecting, expiring or expired keeps **Disable** and **Remove** (and **Reconnect**, except when expired) as hover icons, using the existing icon buttons. On those rows the status text steps aside on hover or focus for the icons (as a Connected row hides its status), so the row never widens or covers the text buttons; the icons sit before the text buttons so those keep their positions (a click aimed at Ignore or Pair again cannot land on an icon). Reconnect on a reconnecting machine retries at once instead of waiting out the backoff.
- An ignored machine shows **Unignore** instead of the static "Ignored" label; it clears the stored ignore.
- The row's text buttons became icon buttons at the owner's request (icon table reviewed in chat): Pair again = Link, Enable = Play, Ignore = BellOff, Unignore = Bell, each with a title and a machine-named label, at the same 22 px size as the hover icons. Review of this change: APPROVE WITH NITS (layout and hover swap measured unchanged; the icons are muted grey where Pair again used to be a coloured link; an ignored machine has no text cue beyond its dimmed status and the Bell icon; the Disabled row's Enable is now a Play icon). A Disabled row's Remove (trash) icon is always visible instead of appearing only on hover (owner request; checked in a 280 px render, not re-reviewed).
- Reconnect timing (owner question): the extension's own backoff is 2 s doubling to a 60 s cap (T3's app uses jittered 2 s to 5 min); no periodic check runs while connected, a drop is noticed when the socket closes.
- Validation: pure action-set tests for each status, an unignore persistence test in the catalog tests. A first approach that reserved icon width at rest squeezed the machine name out in narrow panels (review blocker) and was replaced by the hover swap. `verify-views.ts` already fails on unmodified `a203643` at "Snooze opens beside the parent".

#### v0.3.9

- The Machines description moved to an ⓘ beside the title (shown in the list only while no other machine is added).
- One remove (trash) button per machine opens a menu: **Remove from VS Code** (the existing VS Code confirmation) and **Remove agent access** (confirmed in the menu). Each option describes its effect on hover and in the menu; the separate inline "Remove agent access" link is gone. Machines with agent access only get the same button.
- Agent chips read **Agents (Auto)**, **Agents (Read only)**, … or **Agents (expired)**. Machine rows have more line spacing.

#### v0.3.10

- Each machine with Conversations shows whether this window's project is on it, or offers **Add *project*…** to clone it there from the sidebar, using the composer's clone form and pipeline without starting a chat. Clone progress, Cancel, Retry and Remove show on the machine's row.
- Machine status is a solid light (green, amber, red; hollow when disabled) on the bottom-right of each machine's icon, replacing the "Connected" / "Reachable" text; other states keep their text.
- Machine rows: actions (project icon or add-project button, problem fixes, Reconnect, Disable, Remove) are always visible in solid colors on the name line; the address moves into the name's tooltip. A capability the machine lacks is a solid red **Conversations** or **Agents** tag that enables it when clicked, replacing "Pair to see conversations" and "Let agents use this…". The project's presence is a repository icon instead of a "✓ project" chip.
- Same-version cosmetic update: hide the project icon and add button once the repository is available. A connected remote machine missing the repository replaces only its own green dot with a solid green triangle and white exclamation mark; its tooltip names the missing project and, when available, the add-project button. Connection warnings/errors keep priority, and missing repositories never affect the collapsed title. All other row styling stays unchanged.
- Cosmetic-update validation: typecheck/build and the three focused peer/environment test files pass; UI fixture syntax and `git diff --check` pass. Fresh-context Codex review against `7d9383f`: approved, including unchanged native-undo code/guards. The updated UI assertions were not exercised, and native undo was not rerun, at the owner’s request. Packaging waiver (`T3_VSCODE_NATIVE_UNDO_WAIVER`): "Owner requested skipping interactive tests for cosmetic machine badge/button visibility changes; composer, bridge and undo behavior are unchanged." Version remains 0.3.10; the owner authorized its stable release on November 3, 2026, including merging to main, pushing, tagging and GitHub/Marketplace publication.
- Release metadata review against `1bfc6b4`: fresh-context Codex review approved with no blockers before final packaging; only changelog/history/publication documentation changed. Native-undo guards and the documented owner waiver remain intact.
- Published v0.3.10 to the stable channel from `ebf5185` on November 3, 2026, after merging to `main`; annotated tag and GitHub release carry the exact VSIX and checksum. Marketplace download and GitHub digests match. Final cosmetics retain the owner’s documented native-undo waiver. See [publication record](publishing.md#0310-release-channel-publication).
- Regression-review fixes: failed/cancelled clones stop spinning, truncated machine names retain their full-name tooltip, and missing-capability tags use a darker solid red for readable white text. Native verification shares one invisible Xvfb display between VS Code and clipboard helpers and no longer automatically opens a Xephyr window on the owner's desktop.
- Earlier iteration review (before the cosmetic project-badge update) against `57b12a5`: changes required, all five findings fixed, then approved for packaging. Validation: typecheck and build pass; 740/740 unit tests; headless UI checks (including failed clones and name tooltips) pass; real VS Code undo suite 11/11 on the exact source in invisible Xvfb, with the source stamp independently confirmed. `verify-views.ts` passes the composer undo/clipboard guards before the existing "Steer with queued message" timeout. Version remains 0.3.10; local installer only.

### Managed policy

#### v0.3.7

- Show the managing organization in Status and Environments. Apply policy restrictions to provider drivers, permission modes, webhook tasks and locked worktree settings, with explanations in the interface.
- Validation: typecheck clean; 711/711 unit tests; `pnpm run build`. Live against an isolated T3 Code 0.1.6 server (temporary base directory and port) with GPT-6 Luna (low): `scripts/verify-host.ts` and `scripts/verify-scheduled-live.ts` pass. Fresh-context Opus regression review against `a6dc78e`: BLOCK (restoring a worktree Git no longer lists; Stop right after Send left the run held), both fixed in `8303223` with tests; re-review APPROVE. Its two non-blocking Stop fallbacks were then applied.

### Missing-server setup

#### v0.0.1

- Report a missing local server and clarify explicitly started isolated development servers.

#### v0.0.7

- Add installation/service/manual-start links, copyable commands, Retry connection and native Settings.
- State that remote servers are not supported yet.

#### v0.1.13 — onboarding revision

- Lead with installing the CLI, opening T3 and configuring a provider; describe the background service as optional and allow service-first setup.
- Replace the invalid `t3 service start` hint with supported startup, status and restart instructions based on the actual connection failure.
- Distinguish missing/stopped servers, failed probes, protocol mismatch, a missing CLI and pairing/transport errors using host-supplied diagnostics.
- Keep copyable commands scoped to the configured home with shell quoting, preserve isolated development hints and omit normal-service instructions for custom homes.
- Open Sessions directly when ready and show provider guidance above existing sessions without a success page; retain editor conversations and drafts across reconnects.

### Settings organization

#### v0.3.17 — Composer category

- Add the Composer category with **Send Shortcut**, between Reading and Usage.

#### v0.3.16 — fork feature opt-in

- Add `t3-vscode.forkFeatures.enabled`, disabled by default. Each feature requires the connected server to advertise a sufficient fork revision.

#### v0.2.0 — local follow-up

- Add the Refresh category with default, usage and worktree intervals in minutes. Hide the deprecated usage-seconds setting from the Settings UI while retaining explicitly saved values.

#### v0.0.9

- Group native settings into Appearance, Reading, Usage and Connection with stable ordering.
- Preserve existing setting keys so configured font sizes, navigation, usage accounts and server paths still apply.

#### v0.1.10

- Remove the two-column mode and sensitivity settings while keeping the Reading category for message navigation.

### Native themes and fonts

#### v0.0.1

- Use VS Code theme tokens for the chat surface.

#### v0.0.3

- Add persistent interface, prompt and code font-size controls.

#### v0.0.4

- Register font controls in native VS Code Settings.

#### v0.0.7

- Apply editor/sidebar/input colors and native fonts throughout Sessions, Chat and Usage.

#### v0.0.8

- Use the editor foreground for readable message text and the main foreground for activity labels.
- Theme inline graphics, Mermaid, math and equation menus without adding animation.

#### v0.0.9

- Keep the native settings shortcut in the session manager after removing the editor History page.

#### v0.1.13

- Match search-result text to chat font size and line height, and give entered prompt text the theme’s input foreground at full opacity.

### T3 VSCode branding

#### v0.3.28 — which T3 Code

- The README says that the extension is unofficial, works with the official T3 Code and needs no fork, and that Fork Features are off until the user turns them on. A table compares what each server offers, without judging.

#### v0.0.7

- Rename the extension, commands, documentation and setup instructions to T3 VSCode.
- Use supplied ribbon icons for the activity bar and editor tabs.

#### v0.1.10

- Prepare alpha listing metadata, repository/support links, keywords and root license/changelog/support files.

#### v0.1.11

- Add README screenshots of the actual extension showing equations, diagrams, interactive graphics and quote comments.

#### v0.1.12

- Set the permanent Marketplace identity to `hungtienhuang.t3-vscode` using the owner-confirmed publisher.

#### v0.1.19

- Rewrite the README listing as a scannable landing page: what the extension is, the screenshot gallery, a short feature table, a three-step quick start and a compact **Scope and limitations** section, following this repository's own response-style rules.
- Move the exhaustive reference material (settings enumeration, connection diagnostics, usage meters, sessions and drafts, composer and editing, references and attachments, rendering, find in session, scheduled tasks and local VSIX installation) into the new user-facing [user guide](user-guide.md) without duplicating it in the README.
- Keep the T3 Code install/service links, the Marketplace channel banner and the Linux, local-server and remote-server caveats. Restate the specialized tool preview and interactive checkpoint restore limits as [the architecture document](t3-vscode-architecture.md) records them, and keep cross-window chat movement as unverified.
- Document the automatic usage refresh in the user guide, including the jittered interval, the deferral while a session is busy, the pause while no meter is displayed, and the single-instance target when exactly one meter is shown.
- Add four README screenshots — an agent-only response diff in VS Code's diff editor, **Find in session**, the model catalog with effort and permission controls, and the scheduled task editor — captured from the real extension in an isolated profile.
- Extend `scripts/prepare-readme-fixture.ts` with a Git-backed demo workspace and a synthetic saved turn (baseline tree, two ready checkpoints and one completed run) and `scripts/capture-readme.mjs` with the matching capture steps; no capture calls a provider.

### Isolated development and packaging

#### v0.3.21 — `verify-ui.mjs` Sessions search stop (resolved)

- The long-known stop at the Sessions search step (the "subagent-archive stop") was the fixture,
  not the view: Sessions asks for message-content hits 150 ms after typing, and the fixture's
  catch-all answered that request with the whole state object instead of a list, so
  `ThreadList` threw `data.map is not a function` and React unmounted the page whenever the
  debounce fired before the next step. The fixture now answers `searchThreads` with a list, as the
  host does. Reproduced on `0fd552c` with its own vendor (3 of 3 runs); three consecutive passes after.

#### v0.3.21 — Windows dependency notices

- Run the pnpm command shim through cmd.exe on Windows. The notice generator retained 266 production dependency entries locally.

#### v0.3.20 — prerelease verification

- Gemini 4 Neon and Muse Wonder Full independently approved the candidate with the T3 Code v0.1.16-rev.6 packages.
- Type checks, all 955 unit tests, webview and composer checks, preview tabs, view checks and 14 two-server checks passed. Isolated VS Code passed native undo and redo without a waiver, sidebar reordering, moves in both directions with draft and reading position restored, and the expanded session lists.

#### Unreleased — `verify-views.ts` found broken since before v0.3.11

- `scripts/verify-views.ts` did not run to completion, and had not since before the v0.3.11 release.
  Confirmed against the released baseline `79eb3a4`, which fails the same way. The composer's undo
  guard was unaffected — `verifyComposerUndo` runs early in that script and passed throughout — but
  every check after the queue section was being skipped. It now runs end to end again.
- Three stale expectations repaired here: the queue control's label (`Steer with queued message` no
  longer exists anywhere in `src/`; it is `Send queued message now`), that control being *absent*
  rather than disabled for an unsteerable active turn since v0.2.4, and the Copy submenu's contents,
  which this release legitimately extends with **Link**.
- A fourth apparent failure at the "Unsupported steering safely queues" step turned out to be a
  consequence of the third: the stale wait timed out after 30s and left the queue in a state the
  next step then misread. With the wait corrected, the dispatch mode resolves as expected and the
  script passes.
- `scripts/verify-native-turns.mjs` carried the same stale label and was corrected too, though it
  was not run here: it needs real VS Code. The separate native-undo gate
  (`scripts/verify-native-undo.mjs`, via `verify-edh.mjs --undo-only`) still must be run in real
  VS Code before any VSIX.

#### v0.3.18 — fork vendor synchronization

- Pin the client packages to T3 Code fork v0.1.16-rev.2 in [vendor/VERSION.json](../vendor/VERSION.json). The fork can automatically link paired machines for agent access.
- Keep the Labs setting readable from older servers.
- Fresh-context regression review approved `a814183..bcc6ab4` for packaging (9.5/10). All four findings were fixed, and the full browser UI suite passed, including image-paste undo and redo.

#### v0.3.16 — fork vendor synchronization

- Prepare the owner-authorized prerelease on `t3/fork-sync`, synchronizing the tagged fork source and keeping its provenance in `vendor/VERSION.json`. Final delta review and publication are pending.

- Recreate the pinned source and client dependency closure from the fork with `scripts/sync-vendor.mjs`; provenance lives in `vendor/VERSION.json`.
- Align Effect and adapt the asynchronous Windows command resolver and attachment-size formatter while preserving the extension's existing adapters.
- A fresh-directory sync reproduced the complete vendor tree. Typecheck, unit tests and production build passed. Deterministic composer and UI undo tests passed, along with the real VS Code native undo gate on the exact source in a disposable home and private display. The initial run timed out during a new-chat side-reference focus handoff; the unchanged rerun passed both tab surfaces.

- Fresh-context regression review by Claude Opus 5.5 of `v0.3.15..6f83d3c` concluded **OK to package**. Findings R1–R3 and N1 were fixed, covering catalog lock recovery and token renewal, scheduled task result-session unbinding, and local model preferences while server settings load. The reviewer noted that a failed temporary-owner unlink after acquisition may hold the lock until its 30-second stale timeout, and crash recovery retains small recovery markers and tombstones in `environment-locks/`. Both notes are non-blocking.
- Final verification on `6f83d3c`: typecheck, 921/921 tests and production build passed. The real VS Code native undo gate passed on both the new-chat panel and existing-session custom-editor tab using an isolated T3 home, VS Code profile and private Xvfb display. The verification stamp matches the final source.

#### v0.3.15 — vendored T3 Code pinned to 0.1.11; release verification

- Move the vendored packages from tag `v0.1.10` (`7d32075e37`) to tag `v0.1.11` (`59651c1761`,
  2026-11-20), 643 upstream changes. One closure file is added (`issue-tracker-linear`
  `shared/issueUrl.ts`) and `gt-i18n` 1.0.40 becomes a runtime dependency (English text needs no
  setup). Every vendored file matches upstream except the documented patches. No RPC was removed, so
  the minimum server stays 0.1.5. Usage text moved upstream from `usageLimits` to `usageLimitsCopy`.
- Not ported (owner decision): the Issues page and linked issues, browser tunnels and port
  forwarding, app translations, usage pace and title shimmer.
- Validation on the final source (`377f746`): typecheck clean; 888/888 unit tests (with
  `CHROMIUM_PATH`); `pnpm run build`; `verify-views.ts` 16/16; `verify-ui.mjs` 6 PASS lines;
  `verify-composer-undo.ts` including both side-chat insertions, chip removal and reply cancel. Real
  VS Code `verify-edh.mjs --undo-only` 18/18 on the exact source against an isolated T3 Code 0.1.11
  server (scratch home under `/tmp`, OS-assigned port, rich fixture), including Add to main chat and
  the side-chat `@` mention in a new chat panel and a session tab; no waiver. An earlier run failed
  twice at the sidebar-to-composer focus step while another project held the machine at load ~25; it
  passed first time once load fell. Live `verify-host.ts` 4/4 and `verify-edh.mjs --requests-only`
  2/2 (second attempt; it needs `workspace/example.ts` in the isolated home) with GPT-6 Luna Low.
  Key-bound pairing was checked live against isolated T3 Code 0.1.11 servers: pairing stores its key,
  DPoP socket and HTTP requests, renewal (twice from one token), refusal for another key, a key-bound
  token refused as bearer, and the real refusal shape (`EnvironmentAuthInvalidError`,
  `invalid_credential`). The multi-view reorder check had waited on the wrong element (test fix only).
- Reviews: fresh-context regression review (Claude Opus) APPROVE WITH NITS; Fable security and
  performance audit "ship after fixes" (all should-fix items fixed: assistant leading-whitespace
  markers, pairing-scoped renewals, proof-refusal handling, idle catalog writes, renewal loops); a
  five-round council (Claude Opus 6.5→8→8.5→9→9.5, Codex Sol 5→6→7→7.5→7, Gemini Neon 7→8→9→9.5→9.5,
  Muse Wonder Full 6→8.5→9→9→9.5; Muse and Gemini paired with a GPT-6 Luna helper from round 3/4),
  whose findings were fixed except one declined point: two windows re-pairing two different
  machines within the same moment can lose one catalog update, as in v0.3.14 (last write wins; VS
  Code secret storage has no cross-window lock). A final fresh-context regression review (Claude
  Opus) approved with nits (side-chat user guide, availability wording, a closed source tab), fixed.

#### v0.3.14 — vendored T3 Code pinned to 0.1.10

- Move the vendored protocol and client-runtime packages from tag `v0.1.9` (`24e77473ec`) to tag
  `v0.1.10` (`7d32075e37`, 2026-11-16), covering 1,924 upstream commits. No closure packages or
  closure entries were added; every vendored source file matches upstream except the seven
  documented local patches, which all still apply unchanged.
- Effect moves to 4.1.3. `client-runtime` gains `remark-gfm`, `remark-parse` and `unified`;
  `shared` gains `get-east-asian-width` and `micromark-util-decode-string`; `@pierre/diffs` moves to
  1.7.0-beta.4.
- No RPC was removed or renamed, so the minimum supported server stays 0.1.5. New RPCs
  (`server.checkSecretSource`, `pullRequests.subscribeLinkedThreadRefreshes`) are not used yet.
- Upstream dropped the separate `slash-model` trigger: `/model` is now an ordinary slash-command
  trigger whose query matches the local /model action, so the extension's rewrite was removed
  (pingdotgg/t3code `16ff4b45ee`). As a result `/model <text>` no longer keeps the menu open, so
  Enter sends that text as a prompt instead of opening the model picker. Windows-style paths now stay
  out of the menu (`f41e8b3c10`). A `/word` later in the prompt opened the menu before this sync too.
  `src/shared/composerSuggestions.test.ts` pins this.
- A conversation whose latest run was stopped or cancelled no longer shows the Done badge,
  matching T3 Code 0.1.10 (`40dcbc5f6a`).
- Snoozed conversations count wake time in clock minutes (upstream `04572419e4`): a fresh one-hour
  snooze reads "wakes in 1h" instead of "60m". `scripts/verify-views.ts` now expects that label.
- Validation (covers this entry and the other v0.3.14 entries): typecheck clean; 826/826 unit tests
  (`src/host/worktrees.test.ts` is intermittently flaky on `main` too); `pnpm run build`, bundles
  +2.1% host and +1.3% webview. `verify-views.ts` 16/16 and `verify-ui.mjs` 5/5 on the final source.
  On this heavily loaded machine (load average ~90–140) `verify-ui.mjs` sometimes timed out at the
  "Search threads" step, which also happens on untouched `main`, and occasionally at the
  interactive-graphic step after a rail jump. The latter was traced to a rail-jump race that exists on
  v0.3.13 too (see [Message navigation rail](#message-navigation-rail)) and is fixed in v0.3.14.
- Performance: `_tools/hostbench.mts` (300 conversations, 4,000-item transcript, three views; its
  sample items needed the full assistant-message field list to decode), alternating 4 runs each:
  build per update median ~50 ms on `main` vs ~48.5 ms on this branch, snapshot 2,041.4 KB vs
  2,041.4–2,042.3 KB per view, i.e. no measurable change. Bundles +2.1% host, +1.3% webview.
- Real VS Code `verify-edh.mjs --undo-only` 14/14 on the exact source against an isolated T3 Code
  **0.1.10** server (scratch runtime and base directory under `/tmp`, OS-assigned port), including the
  new reply case in a new chat panel and a session tab; no waiver. The run needs `CHROMIUM_PATH` when
  `/usr/bin/chromium` is absent, and the rich fixture (`prepare-rich-fixture.ts`, both stages) for
  `clipboard-fixture.png`. Live `verify-host.ts` passed against isolated 0.1.10 and 0.1.9 servers
  (GPT-6 Luna Low).
- Reviews: a fresh-context regression review (Claude Opus) approved with nits; a Fable performance
  and security review found no high-severity issue (fixed: background carry no longer takes focus,
  host checks a reply's conversation, machine and opening length, unanswered-question list capped,
  stale typed answers dropped). A fresh re-review blocked on replies in forked conversations (fixed:
  a response the conversation shows is accepted) and a lost answer when a send fails after Stop
  (fixed); a final re-review approved with nits. Reply records keep the local machine id, as quotes do.

#### Unreleased — vendored T3 Code pinned to 0.1.9

- Move the vendored protocol and client-runtime packages from `61c3794` (0.1.6) to tag `v0.1.9`
  (`24e77473ec`, 2026-11-11), covering 882 upstream commits.
- Vendor four new closure packages: `source-control-cursor-origin`, reached from the source-control
  registry, and `secret-provider-{definitions,core,onepassword}`, reached from the client-runtime
  secret-request module. External dependencies are still Effect only, which stays at 4.1.2.
- No RPC was removed or renamed, so the minimum supported server stays 0.1.5.
- Handle the new `snapshot-required` shell-stream event added in T3 Code 0.1.8. It answers only a resume that asked for
  `httpSnapshotFallback`, which this client never requests, so all three subscription paths ignore
  it instead of reading delta fields it does not carry.
- Adopt upstream's `Schema.TaggedError` refusal signature in the MCP app frame.
- Local vendor patches are now seven: the previous Windows launcher and scheduled-task adapters,
  plus `send` parameter annotations in `client-runtime/src/rpc/session.ts`, which upstream leaves to
  `@effect/tsgo` inference and plain `tsc` rejects. `./state/thread-history-merge` no longer needs a
  hand-added export.
- Validation: typecheck clean; 741/741 unit tests across three consecutive runs; `pnpm run build`
  clean, with no three.js or JSZip reaching either bundle. (`@pierre/diffs` is present by design:
  `src/host/turnDiff.ts` imports `parsePatchFiles` directly. The vendor caveat concerns the
  *vendored client-runtime's* diff modules, which stay unreached.) Live against an
  isolated T3 Code **0.1.9** server (temporary base directory, port 47778): pairing, the bearer
  exchange, shell decode (27 advertised models), thread creation and projection load, rename
  round-tripping through the shell stream, archive, reconnect and delete all pass.
- Live provider turn verified with `scripts/verify-host.ts`: a focused new thread streams and
  completes an assistant reply, rename/pin/unpin apply, and an archived thread stays selectable
  across a reconnect and restores. `scripts/verify-scheduled-live.ts` also passes, covering task
  list/subscribe/create/edit, model and low-effort persistence, origin and a disabled save — the
  path that exercises the patched `contracts/src/scheduledTask.ts` against 0.1.9's new
  `threadMode` field.
- The default GPT-6 Luna account was at its usage limit, so both runs used an explicit
  `T3_VSCODE_TEST_MODEL=claude-haiku-5-5`, the cheapest model the isolated server advertised. This
  is the documented override for an inexpensive alternative, not a silent premium fallback.

#### v0.0.1

- Add isolated Default-profile development tasks and bundle runtime dependencies and license notices into a local VSIX.

#### v0.0.3

- Put generated installers in the Git-ignored `target-installer/` directory.

#### v0.0.4

- Add native VS Code workflow checks using isolated user-data, extension and shared-data directories.

#### v0.0.8

- Include the lazy Mermaid bundle, KaTeX stylesheet, local fonts and bundled dependency notices in the VSIX.
- Add schema-validated rendering fixtures that require an isolated server to be stopped before seeding.
- Verify native graphics, actual clipboard paste, file picking, attachment delivery and untouched-chat cleanup.
- Select GPT-6 Luna with low effort for live provider tests and require an explicit model override instead of a premium fallback.

#### v0.1.10

- Mark packaged installers as Marketplace prereleases and include the project license, changelog and support information.
- Require a root license instead of bypassing the packager’s license check.

#### v0.1.11

- Capture README images in a disposable native VS Code profile using schema-validated synthetic history without provider turns.
- Include the screenshot assets in the installer and remove the separate release-label metadata and encoder.

#### v0.1.12

- Move source setup, F5 debugging, automated verification and packaging instructions into [Development and testing](development.md).
- Verify native Ctrl+K routing, saved prompt selections and unsaved source snapshots in disposable VS Code storage without provider turns.

#### v0.1.13

- Add deterministic host and browser checks for full-session search without provider calls.
- Prepare the reviewed 0.1.13 installer for the release channel with `preview: false` and no prerelease property.

#### v0.1.14

- Package the Windows pairing fix as `target-installer/t3-vscode-0.1.14.vsix` with `preview: true` and the prerelease property.

#### v0.1.15

- Package the verified preview runtime as `target-installer/t3-vscode-0.1.15.vsix` with `preview: false` and no prerelease property.

### Release versioning

#### v0.3.7

- Each published version gets an annotated Git tag `vX.Y.Z` at its exact source commit and a GitHub release (a GitHub prerelease for the Marketplace prerelease channel) with the VSIX and its `.sha256` attached and the changelog section as notes. Owner request: "we should also maintain github tag and release".

#### v0.1.10

- Track major.minor.stage.build in release.json, with 0/1/2/3 denoting alpha/beta/RC/stable.
- Encode stage × 10000 + build in the Marketplace patch component and validate the manifest before packaging.
- Prepare label 0.1.0.10 as Marketplace v0.1.10 while preserving historical version entries.

#### v0.1.11

- Replace the label/encoding scheme with one package.json version used by the README, changelog, installer and Marketplace.
- Use Alpha as a stage description and keep the prerelease channel separate from the three-number version.

#### v0.1.13

- Keep version 0.1.13 for its first Marketplace release-channel publication; retain 0.1.12 as the preceding prerelease.
- Separate feature changes and onboarding into Git commits, with publication metadata in a final release commit.

#### v0.1.14

- Use the owner's authorized v0.1.14 for the Windows pairing prerelease because Marketplace requires different versions across release and prerelease channels.

#### v0.1.15

- Advance to v0.1.15 for the owner-authorized release-channel promotion, preserving the published v0.1.14 preview.

#### v0.1.16 — local packaging policy

- Keep the manifest version unchanged until the owner explicitly requests a version change; publish only the specific version/channel the owner authorizes.
- Complete task configuration, independent regression review and relevant verification before packaging; keep application changes inside the extension repository.

### Feature tracking and regression review

#### v0.0.8

- Add the linked overview table and concise per-feature version histories in this document.
- Require a separate agent with fresh context to review regressions before each VSIX is packaged.

## Release verification

### v0.0.8

- Pass 108 unit tests, TypeScript checks and JavaScript syntax checks.
- Pass deterministic browser and shared-host checks for navigation, themes, graphics, attachment drafts, subagents, usage refresh and existing conversation controls.
- Pass isolated real VS Code checks for equations/copying, the actual HTML mockup, image paste, native file picking, provider delivery, thumbnails and empty-chat cleanup.
- Pass native references/citations, conversation handoff, saved checkpoint diffs, Queue/Steer, task progress, font settings and account-usage controls.
- Reject six linked writable fixture paths without changing an external sentinel.
- Obtain a fresh-context regression audit against `3c34c58` with no blocking production regressions after resolving its findings.
- Verify the subsequent inexpensive-model test defaults without further model calls; the completed native runs used Codex before that preference changed.

### v0.0.9

- Pass 113 unit tests, TypeScript checks, bundle builds and JavaScript syntax checks.
- Pass deterministic browser and shared-host checks for reading pages, stable streaming, media resizing, navigation, independent drafts and Queue/Steer.
- Pass isolated native VS Code checks for the sessions-only sidebar, account refresh, reported-window meters, grouped settings and live font changes.
- Pass native editor references, exact saved checkpoint diffs, real provider replies, queued-message promotion and task progress.
- Pass native two-column graphics, equation copying/previews, full-height command details, image paste/picking, attachment delivery and empty-chat cleanup.
- Pass native input notifications that reveal an existing conversation tab without duplication and resume the provider after answering.
- Use GPT-6 Luna with low effort for live provider checks in an isolated T3 home and disposable VS Code profiles.
- Obtain a fresh-context regression audit against `72d60c8` with no blocking production regressions after resolving its findings.

### v0.1.10

- Pass 117 unit tests, TypeScript checks, bundle builds and JavaScript syntax checks.
- Pass deterministic browser and shared-host checks for virtualized single-column reading, streaming, wide equations, navigation, independent drafts and existing conversation controls.
- Verify native equations/copying, Mermaid, interactive HTML, command heights, image clipboard paste, file picking, provider delivery and sent thumbnails in an isolated VS Code profile.
- Pass focused native untouched-chat deletion and typed-then-cleared preservation checks after fixing the test’s Close-button selector.
- Verify localhost browser links, preserved remote hostnames, stage/build version guards, all 43 feature anchors and seven existing setting defaults.
- Use GPT-6 Luna with low effort for live provider checks and isolate T3 state, VS Code storage and the test display.
- Obtain final packaging signoff from a fresh-context regression reviewer against v0.0.8 and the preceding v0.0.9 local preview, with no blocking findings.
- Inspect the generated alpha VSIX’s prerelease marker, seven settings, bundled licenses and 20 math fonts, with no development state or source maps included.

### v0.1.11

- Pass 117 unit tests, TypeScript checks, bundle builds and JavaScript syntax checks.
- Pass deterministic UI and shared-host browser checks for quote cursor placement, selection replacement, comments, source links, independent drafts and existing Queue/Steer behavior.
- Capture three native VS Code screenshots and verify saved-cursor quote insertion, collapsed commands, light/dark themes, KaTeX, Mermaid and HTML without provider turns.
- Verify all 43 linked feature anchors and one v0.1.11 version with prerelease metadata.
- Obtain final fresh-context regression signoff against the v0.1.10 source snapshot and Git baseline `72d60c8`, with no blocking findings.
- Inspect the v0.1.11 prerelease VSIX for exact compiled bundles, three screenshot assets, seven settings, licenses and 20 math fonts.

### v0.1.12

- Pass 121 unit tests, TypeScript checks, bundle builds and JavaScript syntax checks.
- Pass deterministic UI and shared-host browser checks for inline file references, source payloads, independent drafts, quotes, attachments and Queue/Steer.
- Verify Ctrl+K in an isolated native VS Code window, including saved-cursor insertion, selection replacement, unsaved source text, cold startup and last-used chat routing.
- Retain Alt+K and verify that sidebar usage and a second chat preserve the original draft and reference target.
- Verify all 43 feature anchors and the moved documentation's local links without provider turns.
- Obtain final fresh-context regression signoff against `310a34f`, including distinct partial selections on the same source lines, with no blocking findings.
- Inspect the prerelease VSIX's identity, exact bundles, shortcuts, settings, screenshots, math fonts and licenses, then install it successfully into disposable VS Code storage.
- Publish v0.1.12 as [`hungtienhuang.t3-vscode`](https://marketplace.visualstudio.com/items?itemName=hungtienhuang.t3-vscode) on October 7, 2026, with the owner's permission and public repository links.
- Confirm the public prerelease metadata; Marketplace installation remains pending validation as of 04:22 UTC, while the local VSIX installation passed.

### v0.1.13

- The initial v0.1.13 release commits contain double-click conversation renaming and full-session search; later same-version revisions are recorded below, with worktree development kept separately and unversioned.
- Pass 127 unit tests, TypeScript checks and both extension/webview builds against the separated release source.
- Pass both deterministic browser suites, including keyboard search, older activity matches, math source, double-click renaming and preservation of independent drafts.
- Recheck existing graphics, attachments, subagents, queue/steer, references, themes and transcript navigation using the feature overview as the regression checklist.
- Verify all 44 linked feature rows and their introduction/latest-change version entries without provider calls.
- Obtain fresh-context regression signoff against `8b66b1b` with no blocking findings or worktree implementation in the release.

#### Search panel revision — same v0.1.13

- Keep the manifest and dependency versions unchanged while improving search readability and adding the approved panel controls.
- Pass 135 unit tests, TypeScript checks and the extension, webview, Mermaid and math builds.
- Pass both deterministic browser suites, including Above/Side geometry, context lines, ordering, pagination, pointer/keyboard resizing and split-match highlights.
- Verify light/dark themes, narrow fallback, workspace preference persistence, unchanged search jobs and preserved composer DOM nodes and drafts.
- Verify all 44 linked feature entries and obtain fresh-context regression signoff against `76be0b3` with no blocking findings.
- Use disposable browser profiles and fixture data without provider calls, publication or installation into the normal VS Code profile.

#### Editor controls and dense spacing revision — same v0.1.13

- Keep version 0.1.13 and preserve the pre-existing search-panel changes while adding tab History, new-chat actions and Markdown tools.
- Pass 143 unit tests, TypeScript checks and the extension, webview, Mermaid and math builds.
- Pass deterministic browser regression checks for native undo, keyboard editing, independent drafts, queue/steer, search, graphics, references, attachments, themes and virtualization.
- Verify Command Palette and header actions in separate native editor groups, local History selection, title changes and empty-chat cleanup in disposable VS Code/T3 storage.
- Verify all 48 linked feature entries and retain normal VS Code profiles and T3 data without sending provider messages.
- Obtain final fresh-context regression signoff against `76be0b3` and the saved working-tree baseline, with no blocking findings.
- Inspect the local preview VSIX's v0.1.13 prerelease identity, exact bundles, unchanged settings, three screenshots and 20 math fonts without installing or publishing it.
- Correct the stale canonical installer by copying the identical reviewed preview to `target-installer/t3-vscode-0.1.13.vsix` and preserving the superseded build under `archive/`.
- Verify that a forced same-version reinstall in disposable VS Code storage replaces both runtime bundles with the reviewed build without touching normal profiles or T3 state.

#### Composer, recovery and response refinement — same v0.1.13

- Keep version 0.1.13 and preserve the existing rename, History, new-chat and search work from `76be0b3` plus the saved pre-iteration working-tree baseline.
- Pass 157 unit tests, TypeScript checks and the extension/webview, Mermaid and math builds.
- Pass both deterministic browser suites for composer undo/numbering/wrapping, IME, references, attachments, queue/steer, occurrence filters, collapsed/Side search, matched fonts, graphics and 1,000-item virtualization.
- Verify early answers remain visible around steers, typed activity folds independently, late completions keep their original group, accepted sends show Working/Stop before output, Send stays fixed and pinned status carries no message actions.
- Verify native Command Palette/header routing in two editor groups, History, double-click renaming, untouched-chat cleanup and text/image recovery after close/reopen using disposable VS Code storage and the explicitly isolated T3 home.
- Cover process-restart recovery, failed first sends, concurrent draft leases, uploads after closure, removal during recovery and offline edits through host tests.
- Use the 48 linked feature-history entries as the regression checklist and verify their version headings against the unchanged Git release identity.
- Obtain fresh-context GPT-6 Luna regression review against `76be0b3` and the saved working-tree baseline; resolve draft/reconnect/first-send findings and receive final review with no blocking findings.
- Use deterministic fixtures for provider turns; native verification selects advertised GPT-6 Luna with low effort but sends no provider messages, and does not modify normal T3 state or VS Code profiles.
- Verify the canonical `target-installer/t3-vscode-0.1.13.vsix` against the exact built bundles, prerelease identity, 20 math fonts and three screenshots; write its SHA-256 sidecar and archive the superseded same-version previews without installing or publishing.

#### Onboarding revision — same v0.1.13

- Verify the current version from Git (`76be0b3`) and preserve the pre-existing working-tree changes using a saved baseline.
- Pass 163 deterministic unit tests, TypeScript checks and the extension/webview, Mermaid and math builds.
- Pass both browser regression suites, including failure-specific guidance, scoped copy commands, automatic Sessions, provider guidance, light/dark layouts and preserved chat drafts across reconnects.
- Confirm all 48 overview links resolve and review the connection changes against the saved baseline without changing pairing credentials, server lifecycle or editor selection behavior.
- Obtain final fresh-context regression review against `76be0b3` and the saved pre-onboarding working tree, with no blocking or actionable findings and approval for same-version packaging.
- Attempt native setup verification with isolated user, extension, shared and T3 storage; the environment has no display server and Electron’s headless mode could not expose the extension view.
- Keep version 0.1.13 for the requested local installer and retain normal VS Code profiles and T3 state without installation or publication.
- Verify the rebuilt canonical `target-installer/t3-vscode-0.1.13.vsix` contains the exact compiled bundles, unchanged manifest, prerelease marker, notices, 20 math fonts and three screenshots; retain its SHA-256 sidecar and archive the preceding same-version build.

#### Release-channel preparation — same v0.1.13

- Record eight separate feature commits, including the other session’s onboarding work, and a separate combined-regression commit without changing the reviewed runtime.
- Pass TypeScript checks for each intermediate commit, all 163 deterministic unit tests, the extension/webview/Mermaid/math builds and both complete browser suites.
- Recheck draft recovery, composer editing, queue/steer, search layouts and filters, response grouping, onboarding, graphics and virtualization using isolated fixture state without provider calls.
- Obtain final fresh-context GPT-6 Luna regression review against `76be0b3`, with no actionable blockers and explicit packaging signoff.
- Preserve prior isolated native coverage; the onboarding revision’s native display limitation remains recorded above.
- Verify publisher authentication and prepare release-only publication without changing the version or the existing prerelease.

#### Release-channel publication — v0.1.13

- Publish the reviewed package from `eaed9fe` to the Marketplace release channel on October 8, 2026 at 02:52 UTC, without uploading a prerelease.
- Confirm release-only publisher metadata and the exact VSIX SHA-256 `1145eecba0f40d00debc42023867e41584d81ea8dbc899dafa58dbd6f7007b35`, while preserving the existing 0.1.12 prerelease metadata and checksum.
- Verify local VSIX installation using isolated user, extension, shared and T3 storage; Marketplace validation and public discovery are still pending after upload.

#### Windows pairing revision — same v0.1.13

- Keep version 0.1.13 and the release-channel manifest from Git `74aed3f`, with the fix limited to CLI launching and its regression coverage.
- Pass 171 unit tests, TypeScript checks and the extension/webview, Mermaid and math builds.
- Cover Windows PATH/PATHEXT lookup, `.cmd`/`.bat` handling, escaped command paths, literal native arguments, CLI failures and timeouts with deterministic fixtures.
- Exercise a real synthetic CLI process and bearer-exchange fixture on Linux; the same test creates a real `.cmd` wrapper when run on Windows, but native Windows execution is unavailable in this environment.
- Pass both complete browser regression suites and a real isolated Linux T3 pairing, bearer exchange, WebSocket connection and session snapshot without provider turns.
- Obtain final fresh-context regression review against `74aed3f`, including the command-path escaping correction and all 48 feature requirements, with no blocking or actionable findings and approval for local packaging.
- Verify the rebuilt canonical v0.1.13 VSIX has the exact reviewed host bundle, byte-identical webview/Mermaid bundles, unchanged release manifest, 20 math fonts and three screenshots; archive the prior installer and retain the new SHA-256 sidecar without installation or publication.

### v0.1.14 — Windows pairing prerelease

- Publish the Windows pairing revision from the local v0.1.13 installer as the owner's explicitly authorized v0.1.14 preview, using release commit `74aed3f` as the regression baseline.
- Pass all 171 tests, TypeScript checking and the full extension/webview build again for v0.1.14, with no skipped tests or provider calls.
- Confirm the rebuilt host, webview and Mermaid bundles match the previously tested Windows revision byte for byte, retaining both complete browser suites and real isolated Linux CLI pairing, bearer exchange, WebSocket and session-snapshot evidence.
- Independently pass 28 focused pairing, connection-setup, discovery and view tests in fresh-context regression review; inspect all 48 linked feature requirements, credential handling and channel metadata with no blocking findings.
- Verify publisher access and the existing release-channel v0.1.13 package against its recorded SHA-256 before publication; native Windows execution remains unverified.
- Obtain the reviewer's final approval before packaging and verify the 41-file universal prerelease VSIX, its exact runtime/assets, 20 math fonts and three screenshots, followed by successful installation in disposable VS Code/T3 storage.
- Confirm the uploaded prerelease package matches SHA-256 `6bb5df730f752f82619a9ad13d1fae63753f56584618d23c6bc46914b4628b04`, and stable v0.1.13 retains its properties, update time and package checksum.
- Record Marketplace acceptance on October 8, 2026, with public validation still pending at 04:17 UTC and local VSIX installation verified; see [the publication record](publishing.md#0114-preview-channel-publication).

### v0.1.15 — Windows pairing release

- Promote the owner-confirmed v0.1.14 preview to the release channel with version and channel metadata changes only; retain `74aed3f` as the Git comparison revision and the reviewed v0.1.14 source/package hashes as the promotion baseline.
- Record the owner's successful preview test without claiming that automated native Windows tests ran in this Linux environment.
- Pass all 171 tests, TypeScript checking and the complete build again; verify the rebuilt host, webview and Mermaid bundles are byte-identical to the published v0.1.14 preview.
- Retain the earlier browser and real isolated Linux pairing verification for the identical runtime, including CLI pairing, bearer exchange, WebSocket connection and session snapshots without provider turns.
- Independently pass 56 focused pairing, setup, discovery, view and host-state tests in fresh-context regression review; inspect all 48 feature requirements and release metadata with no blocking or actionable findings.
- Obtain final review approval before packaging; verify the 41-file universal VSIX has `preview: false`, no prerelease property, exact reviewed assets, 20 math fonts and three screenshots, then install successfully in disposable VS Code/T3 storage.
- Confirm the uploaded release package matches SHA-256 `b2a4f9ef7b0058161f91b29ed8e5ccb288a2cc08fa7af3fec45caacc58b0ed72`, with existing v0.1.14 preview and v0.1.13 release properties, update times and package checksums unchanged.
- Record Marketplace acceptance on October 8, 2026 with public validation pending at 08:34 UTC; see [the publication record](publishing.md#0115-release-channel-publication).

### v0.1.16 — local installer, unpublished

- Verify the preceding manifest version v0.1.15 from Git baseline `f6af7cb`, then prepare v0.1.16 with the existing release-channel metadata for local use only.
- Commit selected-text image descriptions and model-preference import/management separately, with individual follow-up fixes for valid custom provider IDs and failed native preference writes.
- Pass all 183 deterministic tests without skips, TypeScript checking, extension/webview/Mermaid/math builds, JavaScript syntax checks and all 48 linked feature requirements.
- Pass both complete browser suites against the final runtime, including selected-image descriptions, import, hidden-model search, saved ordering, cross-chat updates, independent drafts, references, Queue/Steer, search, graphics and narrow/theme layouts.
- Independently exercise the installed VS Code Memento implementation with rejecting storage fixtures, retaining confirmed preferences through pending/failed writes, failed cache recovery and later successful saves.
- Obtain final fresh-context regression signoff for runtime `48cb69f` against `f6af7cb`, resolving both P2 findings with no remaining actionable findings before packaging.
- Use disposable deterministic fixtures and isolated T3 storage without provider calls, publication or installation into normal VS Code profiles.
- Inspect the 41-file `target-installer/t3-vscode-0.1.16.vsix` for its release identity, exact compiled assets, unchanged native settings, 20 math fonts, three screenshots and licenses, then write its SHA-256 sidecar.
- Record installer SHA-256 `acf5781622d970a8f071cd2a195615e06b2829b3908adcb121ec576d148bae86`; leave it unpublished and uninstalled.

### v0.1.16 — T3 Web import removal, installer pending

- Remove all manual import entry points and parsing code while retaining the existing preference storage format, local controls, provider-instance isolation and failed-write recovery.
- Pass all 182 deterministic tests, TypeScript checking, the complete extension/webview build and the full multi-view browser suite, including the missing-import control, local model changes and cross-tab broadcasts.
- Use fixture transports, temporary browser profiles and an explicitly isolated T3 home with no provider calls or T3 Code application changes.
- Keep manifest v0.1.16 unchanged and defer the next VSIX until task configuration is implemented and receives its required regression review; the previous installer is not rebuilt or published.

### v0.1.16 — queued-message editor font, installer pending

- Pass TypeScript checking, the webview/Mermaid/math build and the complete multi-view browser suite after matching queued editing to the configurable prompt font.
- Verify equal editor font size and line height at a custom 18 px prompt setting, unchanged compact preview text and preservation of the current composer draft.
- Use disposable browser profiles and an explicitly isolated T3 home with fixture transports; leave the installer pending task configuration implementation.

### v0.1.16 — task management rebuild verification

- Keep the manifest at v0.1.16; commit session activity (`f7d9789`), model drag ordering (`3837930`), task management (`978b807`) and task navigation recovery (`dc9ac0e`) separately with their feature documentation.
- Pass all 193 deterministic tests, TypeScript checking, complete extension/webview/Mermaid/math builds and all 49 linked feature-history anchors.
- Pass both complete browser regression suites, including pointer/touch/keyboard model ordering, task project/session scope, independent creation, 280 px editing, Save/Back/Cancel, failure retention, same-environment reconnect, native navigation events and preserved conversation model/draft.
- Pass real isolated T3 task list/subscription/create/edit checks, including disabled saves, persisted model/Low effort and one completed GPT-6 Luna Low scheduled dispatch with server attribution and saved run model selection.
- Pass real VS Code checks in disposable user-data, extension and shared-data directories, including task creation/editing from chat, independent disabled tasks, Sessions/Account & Usage commands, retained task drafts and unchanged text/image chat drafts; stop the disposable T3 server afterward.
- Resolve the independent review's three P2 findings: task drafts lost during reconnect, hidden Sessions/Usage navigation, and prompt-driven effort choices incorrectly saved as model options (`193d371`); rerun the full unit suite and task UI fixture after the final effort fix.
- Obtain final fresh-context regression signoff for runtime `193d371` against `f6af7cb`, with all three findings resolved and no remaining blockers; the reviewer independently passes the final six task tests, focused browser suite and diff checks before local packaging.
- Build the 41-file `target-installer/t3-vscode-0.1.16.vsix` (2,632,898 bytes) and verify its unchanged release manifest, exact reviewed runtime/assets, current README/changelog, licenses, 20 math fonts and three screenshots.
- Record SHA-256 `57dab245b00b29992b092c56b34a8294c63b3553b76cee8dd2e9935600970730` in the installer sidecar; leave the rebuilt installer unpublished and uninstalled.

### v0.1.16 — compact task manager rebuild verification

- Commit the redundant single-project heading removal separately as `3b171ef`, with its feature history, README, changelog and design notes updated; retain the multi-project selector and manifest v0.1.16.
- Pass TypeScript checking, the complete extension/webview/Mermaid/math build, all 49 overview links and the isolated task browser fixture, including task scope, independent creation, editor navigation/recovery, draft preservation and 280 px layout.
- Obtain fresh-context independent regression approval for runtime `3b171ef` against `0a256a3`, with no blocking findings; the reviewer checks the complete diff, fixture log, feature links, manifest and diff cleanliness before local packaging.
- Use deterministic fixtures and an explicitly isolated T3 home without provider calls or normal VS Code/T3 state changes; keep the rebuilt installer local, unpublished and uninstalled.
- Verify the 41-file v0.1.16 VSIX (2,632,978 bytes) against the reviewed bundles, unchanged host/Mermaid/math assets and manifest, current README/changelog, licenses, 20 math fonts and three screenshots.
- Record SHA-256 `b5951a6737e5b7da80f6db3d068d00eb73641cd987a7014a2e784b5ec856e672` in the installer sidecar without publication or installation.

### v0.1.16 — stable Marketplace upload

- On October 8, 2026, publish the exact reviewed `target-installer/t3-vscode-0.1.16.vsix` by explicit owner request to the stable release channel; keep version 0.1.16, omit the prerelease flag and use package SHA-256 `b5951a6737e5b7da80f6db3d068d00eb73641cd987a7014a2e784b5ec856e672`.
- Confirm `vsce` reports publication completed and the VSIX has `preview: false`; no version bump or tag was made.
- Read back Marketplace metadata after upload; at 22:55 UTC it still listed stable 0.1.15 and prerelease 0.1.14, so public validation/listing refresh for 0.1.16 remains pending and Marketplace installation is not yet verified.
- Recheck at 23:02 UTC; public Marketplace metadata now lists 0.1.16 as stable (`preview: false`) with the exact uploaded SHA-256 above, followed by stable 0.1.15 and prerelease 0.1.14.
- The uploaded VSIX's bundled changelog still says “unpublished,” reflecting its pre-authorization packaging state; the repository changelog is corrected, but replacing this immutable uploaded version would require a new version.
- Keep this exact-version/channel approval scoped to v0.1.16; future uploads still require explicit owner authorization.

### v0.1.16 — local transcript resize fix verification

- Reproduce persistent fractional bottom padding on baseline `b71e129`; add deterministic browser checks for repeated width changes, continuous divider dragging, expanded work, history reading and Latest navigation.
- Pass all 193 deterministic tests, TypeScript checking, the complete extension/webview/Mermaid/math build and the full isolated browser suite, including search/citations, streaming, independent drafts and scheduled tasks; no live provider or normal T3/VS Code state is used.
- Obtain fresh-context independent regression approval against `b71e129` after final source/test changes and successful validation, with no blocking findings; correct the focused test runner's overly broad success summary during review.
- Keep manifest v0.1.16 unchanged; this rebuild is local and does not authorize another Marketplace upload or installation.
- Build and verify the 41-file local VSIX against the reviewed bundles and changelog; record SHA-256 `3d45e2ba1010b002a88166f638a7dc0b0044015b827da68c4acef052e18239e7` in its sidecar and retain the previous installer in `target-installer/archive/`.

## Maintenance

Update the overview's introduction/latest-change versions and the affected feature's version section in the same change. Add an entry only for an actual feature change; documentation-only edits do not change the feature's introduction version. Record removed behavior explicitly and keep historical sections intact. Keep each bullet to one sentence where possible, and at most two sentences.

The packaging workflow is recorded in [AGENTS.md](../AGENTS.md). User instructions remain in [README.md](../README.md); source setup and checks are in [Development and testing](development.md), and host/webview boundaries are in [the architecture](t3-vscode-architecture.md).

### v0.1.17 — Marketplace prerelease publication

- Publish the clean source from `1666397`, compared with stable baseline `b71e129`, to the Marketplace prerelease channel on October 9, 2026, by explicit owner authorization.
- Obtain final fresh-context regression approval with no blocking findings; confirm the release candidate excludes the later resize changes.
- Pass 200 deterministic tests, TypeScript checking, full builds and the browser suite. Package and inspect the 41-file VSIX with `preview: true` and the Marketplace prerelease property.
- Record VSIX SHA-256 `4bcca3233309c4e6d395e044f61270c49fde2ef8a1f0fa0739fc2d3b83fef06f`. `vsce` reported successful publication. At 01:13 UTC on October 10, Marketplace metadata still listed stable 0.1.16 and preview 0.1.14; public listing refresh and validation remain pending.

### v0.1.18 — streaming row overlap fix verification

- Reproduce a persistent 382 px row overlap on `3c6116e` with a deterministic streaming fixture, both with and without the local LegendList patch; the resize-padding fix `5f0b1ba` did not cause it, and the remounting Markdown renderers date from rich chat rendering (`72d60c8`).
- Add `verify-streaming-layout.ts`, which fails on the baseline and passes after the fix in five consecutive focused runs; only a one-frame transient remains when a new image first loads.
- Pass all 200 deterministic tests, TypeScript checking, the full extension/webview/Mermaid/math build, `verify-views.ts` (13 PASS checks) and `verify-ui.mjs` (3 PASS checks) without a live provider or normal T3/VS Code state.
- Intermittent failures in the composer paste-caret check and the resize-while-reading-history check also reproduce on the unmodified baseline; neither involves the changed renderer.
- Obtain fresh-context independent regression approval against `3c6116e` with no blocking findings; the reviewer independently passes 200 tests, TypeScript checking and the full build, sees the streaming check pass 3/3 on HEAD and fail 3/3 on the baseline, and confirms the two intermittent failures also occur on the baseline.
- Apply the reviewer's non-blocking notes: label the resize fix as v0.1.18 and record the internal Markdown renderer change under Markdown and media.
- Build the 41-file `target-installer/t3-vscode-0.1.18.vsix` (2,635,047 bytes) with `preview: true` and the prerelease property; verify its manifest version, publisher, exact host/webview/Mermaid/math bundles, notices, 20 math fonts and three screenshots.
- Record SHA-256 `72d8c71fc7eba97893f13bd921ddd6ae014f87c4d9a658e07c1d8e9345d59156` in its sidecar; the installer is local, unpublished and uninstalled.

### v0.1.18 — release-channel publication

- Publish the reviewed 0.1.18 VSIX (`251cfec`) to the Marketplace release channel on October 10, 2026, with `preview: false` and no prerelease property; the manifest version stayed 0.1.18.
- Pass TypeScript checking and all 204 deterministic tests before packaging; SHA-256 `6745637546405b2f84330a080df0428ae907529c4d311c8252cc551938078de5`.
- Post-publish Marketplace readback showed 0.1.17 prerelease as the latest public entry, so 0.1.18 listing propagation and validation remain pending; Marketplace installation is not claimed verified.

### v0.1.18 — automatic usage refresh verification

- Add automatic usage-meter refresh (`f48d263`) on top of the reviewed 0.1.18 candidate `5600ec6`; the manifest stays v0.1.18 and nothing is published or installed.
- Obtain fresh-context independent regression approval comparing `f48d263` with `5600ec6`, with no blocking findings.
- Pass TypeScript checking and all 204 deterministic tests.
- Build the 41-file `target-installer/t3-vscode-0.1.18-usage-refresh.vsix` (2,635,894 bytes) under a distinguishable name so the reviewed `t3-vscode-0.1.18.vsix` is not overwritten.
- Record SHA-256 `50b8b73c9c67f9cb6eabd30b6d9c55075c18f5ed46d4313c34bdd97312194316` in its sidecar; the installer is local, unreleased and uninstalled.

### v0.1.22 — message footers, session sorting, quote recovery and inline search

- Rebuild at the owner-requested v0.1.22, already present in comparison revision `39759da87156b15a3c432e394bd699845db74c2c`; replace the canonical installer under `target-installer/` without publishing or installing into a normal profile.
- Pass TypeScript checking, 260 deterministic tests, the full extension/webview/Mermaid/math build, both complete browser suites (`verify-views.ts`, `verify-ui.mjs`) and the focused real-DOM Markdown-copy fixture; no live provider or normal T3/VS Code profile is used.
- Obtain final fresh-context independent regression approval against `39759da` with no remaining blockers; resolve the review’s nested-list/literal/table Markdown-copy findings and invalid-selection/keyboard-scope recovery findings before approval.
- The reviewer independently verifies focused shared tests, Markdown-copy fixtures, all/current search highlights in prose and code, streaming repaint, virtual-row removal and cleanup, and inspects the passing full-suite logs.
- Replace and inspect the 45-file canonical `target-installer/t3-vscode-0.1.22.vsix` (3,247,871 bytes), verifying v0.1.22, existing prerelease metadata, exact reviewed host/webview/Mermaid/notices bundles and the changelog after VSCE link normalization; preserve the previous installer under `target-installer/archive/`.
- Record SHA-256 `81915f06a8b4837688e50a65ce0af6e7d1c83c8ef04af0a637cf2529d9e19743` in the installer sidecar; this build is local, unpublished and uninstalled.

### v0.1.22 — stable sidebar search geometry

- Remove the dedicated Sessions container’s extra top padding and reserve an absolute clear-button slot, matching Tasks search-row height/spacing and keeping the field, editable area and action buttons stationary while typing or clearing.
- Pass TypeScript checking, 260 deterministic tests, the webview/Mermaid/math build and the full `verify-views.ts` suite, including exact geometry comparisons at 360px sidebar width and interface font size 20; existing multi-project task selectors keep their separate row.
- Obtain fresh-context independent regression approval against `32cef59` with no blocking findings; preserve compact History, sorting, native theme/font behavior and the existing v0.1.22 manifest.
- Replace the canonical v0.1.22 installer after review, retaining the previous artifact in `target-installer/archive/`; no publication or normal-profile installation is authorized.

### v0.1.22 — ordinary conversations own their shelves

- Classify each ordinary conversation once by its own state; retain subagents only beneath its tree, including search matches and archived descendants. Remove misleading Parent session duplicates and exclude children from shelf counts.
- Pass 262 deterministic tests, TypeScript checking, full builds and both documented isolated browser suites. Cover own-state Un-settle menus, child-only search and lazy archived-child discovery in compact History.
- Obtain fresh-context independent final regression approval against `21fff34` after covering archived-only compact expansion; no blocking findings remain. Keep the owner-selected v0.1.22 manifest.

### v0.1.22 — compact scheduled action and matching sidebar bands

- Use the standard Scheduled tasks header icon with the task count in its tooltip; give Settled, Archive and settings the same height as the Sessions/Tasks tab strip.
- Pass TypeScript, webview builds and both complete isolated browser suites, including 12/16/20px band equality, header icon dimensions, scoped drawer behavior and narrow layouts. Earlier subagent validation passed all 262 deterministic tests and full builds.
- Obtain fresh-context independent final approval against `fd1163a` with no blocking findings; the earlier subagent fix was independently approved against `21fff34`.
- Rebuild the owner-requested v0.1.22 canonical VSIX after approval, retaining the previous installer in `target-installer/archive/`. Preserve existing prerelease metadata; no publishing or normal-profile installation.

### v0.1.22 — stable Marketplace release

- By explicit owner authorization, prepare and publish v0.1.22 to the stable Marketplace release channel; keep the version unchanged, set `preview: false` and omit the prerelease property.
- Preserve the previously reviewed implementation and installer before preparing the stable package; only the channel metadata and release notes change.
- Fresh-context review of the exact metadata delta against `43a2d5d` approved with no blocking findings; final package review also approved the 45-file VSIX and verified runtime assets are byte-identical to the archived preview package.
- Pass package verification: embedded version `0.1.22`, publisher `hungtienhuang`, `preview: false`, no prerelease property and stable `Public` gallery flag. VSIX SHA-256 is `a69e70b331308c8197a3d3e2323ef1fa343d002b7b8f0e5e5c2ec887e06ee54e`; archived the prior prerelease artifact at `target-installer/archive/t3-vscode-0.1.22-prerelease.vsix`.
- Publish successfully on October 17 with `pnpm exec vsce publish --packagePath target-installer/t3-vscode-0.1.22.vsix` after retrying outside the restricted network sandbox. The CLI confirms `Published hungtienhuang.t3-vscode v0.1.22`. The immediate public gallery query does not yet list 0.1.22, so Marketplace validation/propagation is still pending; the uploaded package is stable.

### v0.1.23 — time preferences, selection quoting and archive startup

- Increment the owner-selected patch version from 0.1.22 (comparison revision `2d34881`) to 0.1.23; keep stable package metadata and build under `target-installer/` without publishing or normal-profile installation.
- Pass 269 deterministic tests, TypeScript checking, full host/webview builds and both complete documented isolated browser suites. Verify live time preferences, user and assistant quote menus, Markdown/plain copying, dismissal recovery, optional-comment cancel/save, draft undo and source navigation, plus archive failure/retry and stale-request guards.
- Obtain fresh-context independent final regression approval against `2d34881`; no blocking findings. Address review cleanup to numeric result formatting and restore bounded citation parsing before final verification and packaging.

### v0.1.23 — preview tabs, caption editing and date/time rebuild

- Kept manifest version **0.1.23** and stable metadata as requested; replace the canonical `target-installer/t3-vscode-0.1.23.vsix`, retaining the superseded installer under `target-installer/archive/`. This rebuild is not published or installed into the normal profile.
- Native preview/persistent session and task tabs, image caption editing, content-sized selection menus, stronger composer text, date/time example dropdowns and the strictly-over-14-day absolute session activity display are recorded under their feature sections above.
- Verification passed: **270 deterministic tests**, TypeScript, full build, complete `verify-ui.mjs` and `verify-views.ts` browser suites. Caption Preview/Save/undo and equation context menus both pass; task-tab edits survive sidebar navigation and webview reload, and Cancel leaves the saved task unchanged.
- `verify-preview-tabs.mjs` passed in real Linux VS Code using fresh user-data, extensions and shared-data directories with deterministic host fixtures and an explicitly isolated T3 home. Covered native preview replacement, promotion, existing-tab reuse, History switching/restoration and task tabs opened before initial task data. No provider calls or normal profile mutations.
- Fresh independent regression review against **57d360b** approved final code after resolving stale History resource identity, sidebar selection, restored-task loading, caption Preview/keyboard handling, image/equation stacking and timezone tooltip regressions. The final browser verification passed after review; Windows/macOS native execution was not performed.

### v0.1.23 — stable Marketplace upload

- The owner explicitly authorized public/release-channel publication and requested a low-cost delegate. GPT-6 Luna Low published the exact reviewed installer from `1330052` using `vsce publish --packagePath target-installer/t3-vscode-0.1.23.vsix`; the CLI reported successful publication.
- Published artifact SHA-256: `6faaa1b5d1acda97075d96ec024a7a64041c26ebe2669bf1a3aded18fc41755a`. No rebuild, version change or normal-profile installation was performed.
- Immediate and follow-up public Marketplace queries still returned v0.1.22 as the latest stable version. Upload is accepted; public availability/indexing remains pending. Listing: https://marketplace.visualstudio.com/items?itemName=hungtienhuang.t3-vscode.

### v0.2.0 — worktrees from main (Marketplace prerelease)

- Owner explicitly authorized version **0.2.0** for the Marketplace prerelease channel. Keep version **0.2.0** unchanged, set `preview: true`, and use a separate prerelease installer. Preserve the existing stable local installer and do not install into the normal VS Code profile.
- Fresh-context independent regression review against `main` **e07321ee** approved the final code with no remaining blockers. Fixes cover setup/retry concurrency, removal leases and service switching, persisted handoff retries, parallel draft/attachment retention and creation-failure cleanup, native async defaults, narrow layouts and provider-controlled subagent restrictions. A second fresh-context review approved the final automatic-cleanup and restoration changes after independently checking ownership, trust/activity rechecks, moved-checkout protection and Git administration-directory reuse. Existing visual styles are preserved.
- Verification passed: **377 deterministic tests**, TypeScript checking, full production builds, complete `verify-ui.mjs` and `verify-views.ts` browser suites, and the focused `verify-worktrees.mjs` browser suite. The focused UI checks include page-open/refresh cleanup triggers and the extension-only toggle. The final reviewer independently passed 38 environment/Git tests, both restoration integration cases and TypeScript; the full suite and host build passed again after the final restoration fix.
- `verify-preview-tabs.mjs` passed in real Linux VS Code with disposable user-data, extensions, shared-data and explicitly isolated T3 home directories. Existing preview/persistent session and task tabs, History identity, tab reuse and new-chat defaults remain covered. Tests use deterministic service/Conda fixtures; no live provider calls or normal-profile installation. Windows/macOS native execution and a real Conda installation were not tested.
- The owner approved automatic orphan-environment cleanup with a 24-hour grace period and an extension-only disable setting. Coverage includes grace persistence across windows, orphan records without sessions, cleanup opt-out, missing environments, leases, setting sync and restoration before/after cleanup. Separately launched external Python processes cannot all be detected; the setting can be disabled when those environments must be retained.
- Packaged `target-installer/t3-vscode-0.2.0.vsix` locally and verified its version, stable metadata, ZIP integrity and all 25 bundled distribution files against the final build. SHA-256: `b4df021acc38e20ec6ac5b0778a27babb0d462765f23f1373cae38bc01f78110`. This stable-metadata artifact is preserved. The prerelease package `target-installer/t3-vscode-0.2.0-prerelease.vsix` passed ZIP/metadata validation and its 31 bundled runtime/resource/vendor files match the stable artifact byte-for-byte. Its SHA-256 is `107e71aba85f7b10e4ca890af30a3f026d08bae92413bd8f5d3480d569bb865b`. A fresh-context reviewer approved the channel-only delta; all 590 source snapshot files remained unchanged. The authorized Marketplace prerelease upload reported success, but the October 18 public listing still showed stable 0.1.23 and prerelease 0.1.21, so propagation is pending. See the publication record for details.

### v0.2.0 — local worktree follow-up (not published)

- Preserve the published 0.2.0 artifacts and manifest version. Build the follow-up as `target-installer/t3-vscode-0.2.0-worktree-fixes.vsix`; no new publication or installation is authorized.
- Fresh-context independent regression review compared these changes with the source snapshot of the published 0.2.0 candidate. Fixed its findings for cross-checkout subagent ancestry, repository-subfolder sessions and canonical symlink grouping/header/current-window safety. Final code review approved local packaging with no remaining blockers; the reviewer independently passed 18 real-Git host, 8 grouping, 6 refresh-setting and 21 usage-scheduler tests.
- Validation passed: 402 deterministic tests, TypeScript, the full production build, broad UI and shared-host browser suites, and isolated Linux VS Code session/task preview, promotion, tab reuse and untouched root/worktree chat closure checks. After the final review fixes, host/webview builds, TypeScript, 8 grouping tests and the complete focused Worktrees browser suite passed; the canonical-window guard also passed independent host verification. Fixtures made no live provider calls and did not use the normal T3 home or VS Code profile.
- Packaged the separate 45-file local prerelease VSIX (3,304,643 bytes), verified ZIP/manifest/refresh-setting metadata and all 31 bundled runtime/resource/vendor files against the final build. SHA-256: `fcabfb90aee6ce2b0028ca8ec6d8343517f25b4ab0f447ac013191d0d53283cb`. Both original 0.2.0 artifacts retain their previous hashes. This follow-up was neither published nor installed.

### v0.2.1 — worktree fixes prerelease

- The owner requested version **0.2.1** and explicitly authorized the Marketplace prerelease channel. Carry forward the reviewed local follow-up: repository grouping and visibility, parent/subagent organization, untouched-chat cleanup and shared minute-based refresh preferences. Existing visual styles and service-backed settings behavior remain unchanged.
- Source baseline is `cfb695d`, following separate service/environment (`7eff6ad`) and sidebar/composer (`ee4c75f`) commits. This release changes version metadata and release records only. Prior validation is 402 deterministic tests, TypeScript, production builds, broad/focused browser suites and isolated Linux VS Code tab checks, with final reviewer fixes independently reverified.
- A fresh-context independent reviewer approved the version-only delta with no findings: only manifest version and release notes differ from `cfb695d`; runtime source, settings, publisher and `preview: true` are unchanged. The reviewed 0.2.0 follow-up artifact still matches its recorded SHA-256. Version and review notes were committed separately as `029b82c` before delegated packaging.
- A low-cost delegate built `target-installer/t3-vscode-0.2.1.vsix`, verified ZIP/prerelease metadata and all 31 runtime/resource/vendor assets against the reviewed 0.2.0 follow-up, then published that exact package to Marketplace prerelease. `vsce` reported successful publication. SHA-256: `dc28bf7be0d81e052d59c62577492c978a49710bca0843dce785e6eacc733672`. The October 18 public readback at approximately 23:18 UTC still listed 0.2.0 and omitted 0.2.1, so upload acceptance is confirmed while indexing remains pending. All 0.2.0 artifacts are preserved; nothing was installed into the normal VS Code profile.

### v0.2.2 — chat copy, context meter, revert and restore prerelease

- The owner explicitly authorized publishing the current tree as the next version on the Marketplace prerelease channel; the next available version is **0.2.2**. Source baseline is the single commit that follows `0ec8b69` (v0.2.1); every feature in this version is recorded under its own v0.2.2 entry above.
- Validation: TypeScript, 442 deterministic tests and the full production build passed. A fresh-context regression review compared the tree with v0.2.1 and found two blocking defects, both fixed with tests (a glob-named kept untracked file was deleted by `git clean -e`; Copy as Markdown joined sibling `<div>`s); a second fresh-context review covered those fixes before packaging.
- Packaged `target-installer/t3-vscode-0.2.2.vsix` (SHA-256 `7c411431e37630aa3db8f71d08eea64b3a2a0e5dd4dec546e696e436af5cdc68`) from `8b02ae4` and published it to the Marketplace prerelease channel on October 22, 2026 (05:34 UTC); vsce reported success. Details in docs/publishing.md.

### v0.2.3 — stable release

- Owner authorized version 0.2.3 on the stable release channel; set `preview: false`. Comparison revision `8cf4892` records the prior 0.2.2 prerelease publication.
- Fresh-context GPT-6.1 Sol regression review found no blocking code regressions; clarified documentation of the specialized-only Week fallback. The reviewer inspected the final changes and validation record and approved stable packaging with no blockers.
- TypeScript checking, all 443 deterministic tests and the full production build passed. Tests required an unrestricted local IPC socket; no live provider or normal VS Code/T3 profile was used.

- Built and verified the stable VSIX; Marketplace accepted publication on October 22, 2026. Immediate listing still showed 0.2.2, so public propagation remains pending. See [publication details](publishing.md#023-release-channel-publication).

### v0.2.4 — stable release

- Owner authorized version 0.2.4 on the stable release channel (`preview: false`). Comparison revision `ff784d0` (v0.2.3). Contents: commits `da36d14` (Waiting status, icon footer, picker undo) and `9238e95` (native undo in session tabs).
- Fresh-context Sonnet regression reviews of both commits found blocking issues that were fixed and re-reviewed; final sign-off with no blockers. A fresh-context Haiku review approved the release metadata.
- TypeScript checking, 452 deterministic tests, the full production build and `verify-views.ts` passed. Native undo was verified in real VS Code 1.143 with `verify-edh.mjs --undo-only` against an isolated server and profile; no live provider turn.
- Built `target-installer/t3-vscode-0.2.4.vsix` (45 files, 3.17 MB) from `c7085f4`, SHA-256 `9f4a44f8e4f6ed17240ebf6ef39d674460282806291b2220cd628f116bc9d823`; Marketplace accepted publication on October 22, 2026 (19:26 UTC). Immediate listing still showed 0.2.3. See [publication details](publishing.md#024-release-channel-publication).

### v0.3.4

- Version bump to 0.3.4 with `preview: true`, as the owner requested, for the pre-release channel. Rebuilt `target-installer/t3-vscode-0.3.4.vsix` (45 files, 3.23 MB) from the clean commit `72d8911` (SHA-256 `b3ad43024195de57a19180119dd2341efea1b4b46b2dd397835882f3c8014d60`, manifest `PreRelease=true`). Marketplace accepted publication on October 25, 2026 (16:14 UTC). See [publication details](publishing.md#034-prerelease-channel-publication).
- Pass typecheck, 603/603 unit tests, `pnpm build`, `verify-views.ts` 16/16 and `verify-ui.mjs` up to its known subagent-archive stop with every new check passing.
- Pass isolated two-server checks with live GPT-6 Luna (low) turns: `verify-multi-environment.ts` 17/17, `verify-remote-clone.ts` 4/4 and `verify-thread-attention-live.ts` 6/6.
- Fresh-context regression reviews of each part, with all blockers resolved and final verdicts of APPROVE: the menu, unread state and rail work, starting conversations on another machine, Add to another machine, and the faded-title revert. A metadata review confirmed the manifest, changelog and history; its one wording nit, which listed Regenerate title as new, was fixed.

### v0.3.5

- Stable release of everything since 0.3.3, as the owner requested ("build and publish to stable channel"; version 0.3.5 chosen by the owner). Built `target-installer/t3-vscode-0.3.5.vsix` from `e3688b2` (SHA-256 `0c45ac8d41f61bad982bb06537e26ea825d7c01f3698a70052cfe0afedd177d0`, `preview: false`). Marketplace accepted publication on October 25, 2026 (21:34 UTC). See [publication details](publishing.md#035-release-channel-publication).
- Fresh-context regression review against `1009345`: two blockers fixed (machine-wide auto-settle rule; usage buttons without a hub), final APPROVE WITH NITS. Typecheck, 605/605 unit tests, `verify-views.ts` 16/16 and the isolated live attention check 7/7.

### v0.3.6

- Version bump to 0.3.6 (`preview: false`) as the owner requested ("build the vsix to the next available version number"), then published to the stable release channel on October 27, 2026 at 20:58 UTC from `c93def3` ("publish it", "as release"); SHA-256 `13f6d6c1aea83a70601bfc19174ccdd45225c6fe18fb5d144bf31526708bf476`. See [publication details](publishing.md#036-release-channel-publication). Contains the pooled-usage exclusion of 7-day-exhausted accounts (see [Account usage](#account-usage)) and forks no longer offering the machine chooser (see [Remote environments](#remote-environments)). No visual style changed.
- Fresh-context Opus regression review against `a203643`: APPROVE WITH NITS, no blockers. Nits: an empty fork still lets the worktree/checkout picker treat it as a draft (pre-existing, left unchanged by instruction); the exhausted test uses rounded remaining (≥ 99.5% used); providers whose 7-day window has an unrecognised id are never excluded.
- Checks: typecheck, 614/614 unit tests; review nits above refer to the first two items only.
- Follow-up review (Environments, Fable reset, title): BLOCK first, for icon width reserved at rest squeezing machine names in narrow panels, then BLOCK for text buttons shifting under the pointer on hover. Both fixed (status steps aside on hover; icons placed before the buttons) and measured in headless Chromium: rest layout equals the pre-change layout, Ignore and Pair again stay put on hover. The final reorder is the reviewer's own measured suggestion and was not given a third full review. Open nit: an expiring row's "Expires in…" text is hidden while hovered.

### v0.3.7

- Version bump to 0.3.7 (`preview: false`) as the owner requested ("build it to the next version number"). Adds the Speed control and the `t3-vscode.scheduledTasks.defaultSpeed` setting (see [Effort and permission controls](#effort-and-permission-controls)). Built locally as `target-installer/t3-vscode-0.3.7.vsix`; not published, not committed, and not installed into any profile.
- Fresh-context Opus regression review against `a6dc78e` (the v0.3.6 release commit): BLOCK first, fixed, then APPROVE WITH NITS on the final tree. The version bump changed only `package.json`, `CHANGELOG.md` and this file after that review; no source changed.
- Checks: typecheck, 622/622 unit tests, `pnpm build`.
- Before publication, 0.3.7 grew to include the T3 Code 0.1.6 sync (vendor refresh, protocol fixes, minimum server 0.1.5) and every feature in this version's entries above. Final candidate `33399a4`: typecheck, 712/712 unit tests, `pnpm run build`, `scripts/verify-ui.mjs`, live `verify-host.ts`/`verify-scheduled-live.ts` against isolated T3 0.1.6; release review blocked twice (fixed) and approved, post-approval review approved.
- Published to the stable release channel on November 3, 2026 at 06:27 UTC from `33399a4`, with the owner's explicit permission to push, publish and maintain GitHub tags and releases. The Marketplace download matches the reviewed VSIX (SHA-256 `327f57cf0f682f310e093d76a1eab087f406cad7d659163978d69afacf851890`). First version with a Git tag (`v0.3.7`) and GitHub release carrying the VSIX and checksum.

### v0.3.21

- Version 0.3.21 (`preview: true`, Marketplace pre-release) with the T3 Code 0.1.17 features in this version's entries above and client packages from the released `v0.1.17-rev.0` tag (`8138401701`).
- Fresh-context Opus regression review of `v0.3.20..e7a66f5`: no blocking issues. Its four non-blocking findings were fixed before release (usage provider choice keeps meter settings; launched chats are followed from the shell stream instead of polling; a tab's pasted-key id is dropped on close and send; approvals and answers wait while reconnecting), each with a test that fails without its fix. A fresh-context Opus re-check of everything since `e7a66f5` found nothing blocking; its smaller follow-ups (a drop or closing the window ends or skips the launched-chat wait) were fixed and re-checked until nothing was left.
- Checks on the final source `69c7592`: typecheck clean; 980/980 unit tests (with `CHROMIUM_PATH`); `verify-ui.mjs` 9/9 three times; `verify-views.ts` 18/18 (one earlier run on `816fc79` timed out once under heavy machine load and passed on both re-runs).
- Real VS Code against an isolated T3 Code 0.1.17-rev.0 server (built from the tag commit, seeded isolated home): `verify-edh.mjs --undo-only` 19/19 at 2026-12-19 16:03 ET on the first attempt, no waiver. `--t3-017-only` 5/5 three times in a row (effort shortcuts in tabs and the Secondary Side Bar, pasted-key chip undo, broadcast masking of native surfaces), after fixing a race in that check that read the Thread Actions title before VS Code filled it in.

### v0.3.22

- Version 0.3.22 (`preview: true`, Marketplace pre-release), authorized by the owner on December 25, 2026 ("Yes, as pre-release"), with this version's entries above and client packages from the released `v0.1.17-rev.5` tag (`8608a91348`).
- Regression review with fresh context (Claude Opus 5.6) of `79f9048..622d88a`: one blocking finding, that looking at a picture or page on a question card could send the answer, and four smaller ones (an out-of-date machine could wipe a shared model list, a check that opened VS Code on the desktop, a local sign-in that paired again on every reload, and cloning missing from the guide). All were fixed and reviewed again, with sign-off for `4a22a5a`. The review checked native undo for the changed code. After it only the version and these notes changed.
- Known and left: an open task editor shows the script as it was when the editor opened. Saving does not send it, so nothing is overwritten.
- Checks on the final source: typecheck clean; 1002/1002 unit tests (with `CHROMIUM_PATH`); `verify-ui.mjs` 9/9; `verify-multi-environment.ts` 14/14. On Linux, **Start T3 Code** was run in a sandbox with the released 0.1.17-rev.4 desktop app and service; Windows and macOS are untested.
- Real VS Code on a private display against an isolated server of the released T3 Code 0.1.17-rev.5: `verify-edh.mjs --undo-only` 19/19 at 2026-12-25 00:39 ET, no waiver.

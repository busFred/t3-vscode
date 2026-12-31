# T3 VSCode user guide

Reference detail for the extension's behavior. See [README.md](../README.md) for the overview and quick start, [Development and testing](development.md) for building from source and [feature history](feature-history.md) for what changed in each version.

## Connect to a T3 server

T3 Code 0.1.5 or newer is required. Linux is the first verified platform. Install the T3 Code CLI using its [installation guide](https://github.com/pingdotgg/t3code/blob/main/docs/user/install.md), then run `t3` to start the server and open its web app. Open **Settings → Providers** in T3 (**Settings → Agents** in fork version 0.1.17-rev.4) to connect a provider. Alternatively, keep `t3 serve` running in a terminal and open the web address it prints. Return to T3 VSCode and choose **Retry connection**; the extension pairs automatically and the sidebar opens Sessions directly. If providers still need setup, guidance appears above Sessions while existing conversations remain available.

When T3 Code is installed but not running, choose **Start T3 Code**. It starts the background service if that is installed, or opens the desktop app, and VS Code connects by itself.

Running in the background is optional. On Linux or macOS, `t3 service install` installs and starts the service; see the [service instructions](https://github.com/pingdotgg/t3code/blob/main/docs/user/background-service.md). Stop a manually started foreground server before switching. You can also install the service first and configure providers in T3's web app afterward. Use `t3 service status` to diagnose an installed service and `t3 service restart` to restart it. To use sessions from another machine, see [Other machines](#other-machines).

### Other machines

In T3 Code on the other machine, choose **Create link**. In VS Code, run **T3 VSCode: Add Environment from Pairing Link** and paste the link. HTTPS is required; HTTP is accepted only for loopback addresses. The local server is still found through the T3 home as above. **T3 VSCode: Manage Environments** enables, disables, reconnects or removes a paired machine; removing it here does not revoke the client in T3 Code on that machine.

Open **Machines** from the T3 VSCode view title, between the globe and Settings. A command-palette style list shows paired machines and agent links; type to filter it. **Conversations** means the machine’s chats are available in VS Code. **Agents** shows the access level for agents working on that machine. Use **Add machine…** to set up either capability.

A connected machine missing the current repository shows **Project missing**. Use **Add this project…** to clone the repository there. The machine's actions show progress and offer Retry or Clear if the clone fails. The same is offered in a new chat: open the machine name above the message box and choose **Add to another machine**. That menu stays when T3 Code manages the machines and the Machines button is hidden.

Choose **Add machine…**, enter its address, then select **Conversations in VS Code** and/or **Let agents use it** (both default on when allowed). Choose agent access and enter a fresh pairing code from the other machine’s **Settings → Connections → Create link** (**Settings → Machines** in fork version 0.1.17-rev.4) or `t3 pair`. When adding both, VS Code first signs in for conversations, then creates a separate code for agents using that session. If the second step fails, the conversation access is kept.

The sidebar **…** menu also offers **Add Environment from Pairing Link** and **Manage Environments**.

The Machines title icon shows overall connection health. Green means healthy, yellow means connecting or nearing expiry, and red means a connection failed or expired. Disabled conversation connections and missing repositories are excluded. **Ignore** silences a conversation connection problem across profiles until it reconnects or is paired again.

Each machine has its own dot: green is healthy, yellow is connecting or degraded, red failed or expired, and grey is turned off. Select a machine for its actions; **Machine details** shows the address and server version. Use **Rename** on a connected machine running T3 Code 0.1.15 or later. The name is shared across clients. Clear it to use the computer’s name.

Use **Remove from VS Code** to hide conversations and remove the machine from **Run on**. Use **Remove agent access** to unlink agents. An expired link offers **Renew agent access**.

A machine running T3 Code 0.1.11 or later keeps this computer signed in while you use it: its pairing renews itself and only ends if the machine signs this computer out or it goes unused for 30 days. It then shows **Expired** with **Pair again** and stays in the list. If this computer's clock is off, or a proxy in front of the machine changes requests, it says so and keeps retrying instead.

A machine paired before it was updated to T3 Code 0.1.11 keeps its old kind of pairing until you pair it again with a new link. Older machines keep pairings that last a fixed 30 days and are not extended by use, so pair those again with a new link about monthly. If an older machine rejects this computer before the pairing expires, it is treated as revoked: it is removed from the list in every profile and a notification offers **Pair again**.

Paired machines and their credentials are stored once in VS Code's secret storage and shared by every profile on this computer, so pair each machine only once.

With **Fork Features: Enabled** on a supported local fork server, VS Code automatically adds machines your local T3 server links to with **Full access**, using its own sign-in on each machine. **Manage Environments** labels these connections **Added automatically**. If a full-access link disappears or its access is reduced, VS Code removes its automatic connection and attempts to revoke its own sign-in there. Machines you paired yourself stay in your list. Choosing **Remove** or having your sign-in revoked is remembered across profiles, so automatic addition leaves that machine alone until you pair it again. A linked machine that cannot be automatically added appears as **Linked — Connect** in Manage Environments.

From fork version 0.1.17-rev.4 on, add and remove machines in T3 Code itself, under **Settings → Machines**. The Machines button and the commands that add environments are then hidden in VS Code, and so are the machine health icon, **Rename**, **Ignore**, **Machine details** and giving, renewing or removing agent access; T3 Code's **Machines** page takes their place. Confirming there that machines are yours links them for agents both ways, with full access and no end date. **Agents on other machines can work here** on a machine's page turns their agents away. For less access or an end date, run `t3 environment link`; `t3 environment unlink` ends one link. To clone this project onto a machine that lacks it, start a new chat, open the machine name above the message box and choose **Add to another machine**. **Manage Environments** in the Command Palette still disables, reconnects or removes a machine here, and offers **Sign in** for a linked one that was signed out.

Turn off **Fork Features: Add Linked Machines** (`t3-vscode.forkFeatures.addLinkedMachines`) under Connection to stop automatic additions while keeping link-following removal on. Turning off fork features pauses both automatic additions and removals.

A remote session appears in Sessions only when its project's Git repository (upstream or origin remote) matches a folder in the window. Its row shows the machine name. You can read, reply, queue or steer, approve, rename, archive, pin, fork and use **Edit from here**; file links open in your local checkout. A disconnected machine's sessions stay listed while it reconnects, and commands sent meanwhile report it as disconnected. Each machine uses the single address in its pairing link.

Not yet available for remote sessions: starting new sessions, checkout, branch and worktree actions, saved-turn diffs and **Restore files to this point**. Local sessions are unchanged.

For a machine that already has **Conversations**, click its red **Agents** tag, select access and confirm. VS Code obtains a one-use code from that machine using its own session; the code stays in the extension host. If that fails, paste a fresh code manually. A red **Conversations** tag on a machine agents can already use adds conversation access. Missing capabilities are always solid red tags; click one to enable it. **Remove agent access** is in the machine's remove (trash) menu and asks for confirmation; to end the session on the other machine too, revoke the indicated T3 Code connection there. Agent controls show the server’s explanation when its linked-environment setting or managed policy blocks access.

### Connection diagnostics

Setup distinguishes a missing server, a stopped process, an unanswered probe, incompatible versions and pairing errors. **Connection details** shows the failed stage and diagnostic. Copyable startup commands target the configured data directory; isolated/custom homes keep their own startup guidance and do not suggest installing the normal background service.

## Settings

A managed server shows **Managed by** its organization in Status and Environments. Its policy can disable provider choices, permission modes, webhook tasks or worktree settings; the affected controls show an explanation.

Settings live in **Preferences → Settings → Extensions → T3 VSCode**, grouped under **Appearance**, **Reading**, **Composer**, **Usage**, **Refresh** and **Connection**. Use the native User/Workspace tabs to choose where values are saved, and each setting's **Reset Setting** action to restore its default.

| Setting | Key | Default | Notes |
| --- | --- | --- | --- |
| Font Size: Interface | `t3-vscode.fontSizeInterface` | `16` | Chat text and navigation, 12–20 px. |
| Font Size: Prompt | `t3-vscode.fontSizePrompt` | `14` | Message and queued-message editors, 12–20 px. |
| Font Size: Code | `t3-vscode.fontSizeCode` | `13` | Code blocks, diffs and tool output, 10–18 px. |
| Message Navigation | `t3-vscode.messageNavigation` | `left` | Rail placement: `left`, `right` or `off`. |
| Justified Text | `t3-vscode.justifiedText` | `true` | Longer text has even edges on both sides, as in a book. Long words may be divided. |
| Send Shortcut | `t3-vscode.sendShortcut` | `enter` | When Enter sends: `enter`, `mod-enter-multiline` (Ctrl/Cmd+Enter once a message has several lines) or `mod-enter` (always Ctrl/Cmd+Enter). See [Send shortcut](#send-shortcut). |
| Usage: Follow Active Conversation | `t3-vscode.usage.followActiveConversation` | `true` | Status meters track the focused chat's provider. |
| Usage: Pinned Accounts | `t3-vscode.usage.pinnedAccounts` | `[]` | Accounts always shown in the status bar (per-account meters); when pooled, each pins its provider. |
| Usage: Panel Accounts | `t3-vscode.usage.panelAccounts` | `pooled` | Account & Usage shows a provider's accounts averaged (`pooled`) or as one bar each (`perAccount`). |
| Usage: Status Bar Accounts | `t3-vscode.usage.statusBarAccounts` | `pooled` | One status meter per provider (`pooled`) or per pinned account (`perAccount`). |
| Usage: Pinned Providers | `t3-vscode.usage.pinnedProviders` | `[]` | Provider drivers always shown in the status bar when pooled, such as `claudeAgent`. |
| Usage: Status Bar Windows | `t3-vscode.usage.statusBarWindows` | `["session", "week", "month"]` | Windows the status meters show; add `modelWeeks` for quotas such as Weekly Fable. |
| Refresh: Default Interval Minutes | `t3-vscode.refresh.defaultIntervalMinutes` | `10` | Shared periodic refresh interval for usage and worktrees. Fractional minutes are supported; `0` disables periodic refresh. |
| Refresh: Usage Interval Minutes | `t3-vscode.refresh.usageIntervalMinutes` | `null` | Inherit the default unless overridden. Usage adds up to 20% jitter. Explicit legacy seconds settings remain effective until overridden or reset. |
| Refresh: Worktree Interval Minutes | `t3-vscode.refresh.worktreeIntervalMinutes` | `null` | Inherit the default unless overridden. Manual refresh and checkout-changing actions still update immediately. |
| Scheduled Tasks: Default Speed | `t3-vscode.scheduledTasks.defaultSpeed` | `standard` | Speed new tasks start with on models that offer a service tier or fast mode: `standard` pins the standard tier; `inherit` leaves it to the server or Codex config. |
| T3 Home | `t3-vscode.t3Home` | empty | Empty uses the default T3 home; set it to your server's data directory and reload VS Code. |

Font size changes apply immediately to every view and preserve conversations and drafts. The ⚙ **Settings** button in the sidebar title bar and the **T3 VSCode: Font Settings** command open that native settings page. Existing setting keys and saved values are preserved across versions.

## Sessions sidebar

Set `"t3-vscode.chatLocation": "secondarySideBar"` to open sessions and new chats in **T3 Chat** beside your code. Show the Secondary Side Bar from **View → Appearance**. On older VS Code versions, drag T3 Chat from Explorer to the Secondary Side Bar once. Choose `editor` (the default) for new conversations to open in the editor area. Explicit editor commands, side chats and new worktree chats open in the editor.

In **T3 Chat**, select a conversation tab or use **+** to start another. A new chat inherits the selected machine. Each tab keeps its own draft, references, attachments and reading position.

- Drag tabs to reorder them. With a tab focused, use **←** or **→** to switch, **Home** or **End** to jump to the first or last tab, and **Shift+←** or **Shift+→** to move it.
- Close a tab with **×**, middle-click or **Delete**. Reopen the conversation from **Sessions**.
- Right-click a sidebar tab and choose **Move to Editor**. Right-click a T3 editor tab and choose **Move to Secondary Sidebar**. The same commands are available by right-clicking the conversation header. Moving a chat leaves the default location unchanged.

The sidebar has **Sessions**, **Worktrees** and **Tasks** tabs, each with its own **+** action. Sessions begin directly below search, with one **New Thread** button beside the search field and no project-name row. **Settled** and **Archive** have separate lists. Session activity appears beside the provider: minutes, hours and days through 7 days, then a local date; hover for the exact time.

Use the sort button beside **+** to order sessions by last activity or title, ascending or descending. The menu floats over the list; the view remembers your choice. Pins stay first and subagents stay with their parent.

Use a session’s actions menu → **Tags → Add tag…** to add a tag, or remove an existing tag from the same menu. Click the tag icon left of the sort button to filter Sessions: check one or more tags (a session shows when it has any of them) or choose **Clear**. The same menu holds **Hide tagged threads** for each environment with hidden tags, which turns T3's hide setting on or off for that server and therefore also hides those threads in T3's web app. Drag a pinned session’s grip to reorder it, or focus the grip and use the up/down arrow keys.

With **Fork Features: Enabled** on (see [Models](#models)), the sidebar is arranged as in T3 Code's VS Code-like layout:

- **The first tab** is called **Projects** when no folder or several projects are open, and lists the sessions under their projects, also in Settled and Archive. With one project open, also as several worktrees of it, it is called **Sessions** and has no groups. A project is one row over all your machines. **+** on its row starts a chat there; with no folder open, the folder button opens it in this window.

- **Sessions that wait for you** stand at the top with a yellow band, longest wait first. Yellow always means that something waits for you, also while the agent works on. A session is there when it, a side chat, a subagent or a session in one of its sections has a question or needs an approval. Sessions whose agent works on beside its question come last. Pinned sessions return to their own place once you answered. Snoozed, settled and archived sessions stay where they are.
- **Pinned sessions** come next. Drag a row to move it, press Alt+Up or Alt+Down on it, or choose **Move up** or **Move down** in its menu.
- **Named sections**, such as "Testing", list sessions under the session they belong to. Ask an agent to put a session in a section. Open the session above with its arrow to see them. Settled ones fold under **Settled** in their section. When the session above is settled, snoozed, archived or filtered out, its sessions return to the list. Right-click one and choose **Remove from section** to take it out.
- **Collapse all**, beside the search and in the Command Palette, closes every project and session, also those inside Snoozed, Settled and Archive. The same button on a project closes the sessions in it. Those three sections themselves and the groups inside a session stay as they are.

Select a session to open its chat tab. Selecting it again reveals the open tab. Use VS Code's editor groups, group locking and tab/window movement to arrange chat beside your code. The globe opens the current session in your default browser, using localhost for a loopback server so it can reuse your paired browser session. Working sessions show a static icon and elapsed minutes; a session that is only waiting on delegated subagents or other background work shows a calmer, muted "Waiting" badge instead; Input/Approval badges and VS Code notifications highlight sessions needing a response.

The sidebar title has **Reconnect**, **Open Web UI** and **Settings**, plus its overflow actions; the sidebar itself has no footer. Right-click a session to rename, pin, settle, archive, restore or delete it. The editor has its conversation breadcrumb, browser shortcut and thread actions.

A session opens and closes only by its arrow. The choice is kept for each window over a restart, for up to 60 days after a session is gone. A closed session with the open chat inside has a light gray row. A search, or a tag filter that finds a session in a section, shows it without changing your choice.

Subagents appear beneath their parent session in a tree whose branches start collapsed. Expand a parent to inspect its children; expand a session to see independently collapsible **Updates** (when it has [pages](#update-pages)), **Side chats**, **Subagents** and **Scheduled tasks** groups. Active, Settled and Archive list and count ordinary conversations only, according to each conversation’s own state. Subagents of every state stay beneath their parent; archived summaries load automatically after connection. A parent is never duplicated into another section because of a child’s state. Search expands the ancestors of matching children. Hover or focus a subagent transcript row for its provider, model, current status and elapsed time; click it to open the child, then use **Subagent of** to return. Provider-native child conversations are read-only; T3-owned delegated conversations accept follow-ups. Eligible running subagents have a **Stop** control in Sessions and on their transcript card. Remote delegated tasks also appear under **Subagents**: open a paired child on its machine, or use the pairing hint on an unpaired task.

### Moving a chat

These actions need **Fork Features: Enabled** and a machine whose T3 Code supports them; otherwise they are not shown. They are in a conversation's actions menu and in **Thread Actions**. An action that has to wait, for example for a running response, says why.

- **Continue on another machine…** moves a project chat to a linked machine, with its conversation, unpushed commits and uncommitted changes. The copy here becomes read-only. Machines that cannot take it are listed with the reason. If the other machine cannot tell which project the chat belongs to, choose one from a second list; if it has none, add the repository there first. Chats without a project can move without Fork Features. Archived chats, subagents and side chats cannot move.
- **Move to a new worktree…** gives a chat that has started its own checkout; the next message runs there. Uncommitted edits stay in the project folder, and you are asked first.
- **Move back to the project folder** returns the chat from its worktree. You are asked first if uncommitted edits stay in the worktree.

### Guest sharing

Open a conversation's actions menu and choose **Share with guest**. Create and copy the link; it works once and expires in 24 hours. The guest can see the conversation, including command output and reasoning. A new link ends the current one. Enable guest links in T3 **Settings → Labs** (**Settings → Machines** in fork version 0.1.17-rev.4) if needed; managed policy can also block sharing.

Guest messages and attachments wait for your review. Choose **Send** or **Dismiss** for each one. Use **Stop sharing** in the conversation or its actions menu to end the share.

### Link requests

When a conversation requests a link to another environment, choose **Review link…** or **Choose machine…**. Choose an already linked environment to use it without another code, or choose a known paired machine and provide its pairing code and access level. For another machine, enter its address, access level and a pairing code from its Connections settings or `t3 pair`; alternatively enter an already linked environment ID. Choose **Link**, **Use existing link**, or **Decline**.

## Workspace scope

With a folder open, canonical paths and Git repository identity determine which projects appear. Opening a linked worktree includes its entire project's conversations and tasks, including archived conversations. Multi-root workspaces include each opened folder. An empty VS Code window can browse all server projects and use **No project** when the server supports it. New threads default to the opened checkout, or the selected project when there is no workspace.

The **Tasks** tab also groups this window’s projects by machine, with fold state saved across sidebar reloads. Use the **+** beside the local machine name to create a task there; multi-root windows have a **+** beside each project. Remote groups show “Scheduled tasks are not available for this machine in VS Code”; they have no task controls. Project pickers use the machine name when project names repeat.

### Workspaces

With **Fork Features: Enabled** on, the **Workspaces** tab lists the workspaces of T3 Code: named groups of projects that open together. It is hidden in a window with a single project, also when a workspace opened that window. **T3 VSCode: Open Workspace…** in the Command Palette works in every window: it lists all workspaces, **New workspace…** makes one, and choosing the one that is open offers **Edit**.

- Click a workspace to open it in this window or in a new one. With no folder open, **Open** is the first choice.
- **1 project missing** means that this computer has no copy of it. VS Code asks before it opens the workspace: tick what to copy, change the folder with the button on the row, and choose **OK**. Nothing is copied without that. A copy that fails can be tried again or skipped.
- Right-click for **Open**, **Open in New Window**, **Edit** and **Delete**. **Edit** and **+** ask for the name, then for the projects. A project whose machine is away always stays in the workspace. Deleting removes only the grouping.
- The filter button shows only workspaces that are complete on this computer.

VS Code opens a workspace from a `.code-workspace` file that the extension keeps in its own storage. When the workspace changes in T3 Code, the folders of the open window follow. Settings you write into that file and folders you add in VS Code stay; they are never sent to T3 Code. The window keeps the name the workspace had when you first opened it here.

## Worktrees

With **Fork Features: Enabled** on, Worktrees is a tree: projects (when several are open), machines (when a project has worktrees on another one), worktrees and their sessions. The main checkout has a folder icon and the name of its branch. The right end of a row shows the number of sessions, or the same word as in the session list: **Working**, **Input** or **Approval** when it waits for you, **Waiting**, or **Done**. Right-click a worktree, or use its **…** button, for a new chat there, a new window, a terminal, **Manage…** (environment, setup log, project actions, review and Git), settings and **Remove…**. **Folder is gone** collects worktrees whose folder was deleted; their conversations stay. The tab is hidden when no folder is open.

Open **Worktrees** beside Sessions and Tasks, or use **Worktree** immediately after the permission mode inside the message box. New conversations can use Root, a new checkout, an existing branch/checkout, or a GitHub pull request. Choose the base branch and model allocations before sending; parallel runs each receive their own checkout.

Every window shows the entire project, including its sessions and tasks. Each conversation keeps its own checkout. File references from another checkout show the full source path; choosing a new checkout does not silently retarget an existing reference.

Worktrees has one collapsible group per machine, titled with its machine name. Paired machines list checkouts read from their own server; unavailable connections show an error and keep previously loaded rows. Repository subheadings appear only when a machine has several repositories in this window. Linked checkouts share one repository even when T3 has separate project records for them. **Main checkout** identifies the original Git checkout; other rows are checkouts, not a list of all branches. Detached checkouts include their folder and commit. Submodules have distinct Git identities and appear separately only when they are already visible T3 projects; the extension does not recursively discover them. If several T3 project records share a repository, the settings and action selectors retain their separate service settings.

Use **Machines** at the bottom right to show or hide machines. Visibility is saved for the current service/workspace; machine groups start visible when upgrading from repository visibility preferences. Ordinary conversations appear under their checkout, with side chats and subagents nested beneath their parent in collapsed **Side chats** and **Subagents** groups, including children using another checkout. Their tooltip identifies the child's actual working directory. Counts exclude subagents, and search expands matching descendants. Closing an untouched new chat removes only that conversation; typing or attempting setup preserves it.

Worktrees refreshes every 10 minutes by default, on page open, after checkout changes and with the search bar's refresh button. The refresh icon spins while existing rows stay in place. Ordinary conversation activity does not rescan Git. Override the interval in **Refresh** settings; Sessions and Tasks receive live service updates instead of periodic polling.

Local checkout details provide setup status, logs, terminal, project actions, native diffs and selected-file transfers. Applying files asks for an explicit destination and stops on conflicts. **Continue in new worktree** moves an idle Root conversation with its history; copying uncommitted files is optional. Removing a checkout retains its branch and conversations, so it can be restored later.

### Session branches

A conversation stays bound to its checkout folder, not to a branch. If the checkout's branch changes, for example because an agent ran `git switch`, the session's branch policy decides what happens next:

- **Follow the checkout** (default): sending a message, or retrying setup, records the checkout's current branch for the session. This matches T3 Web.
- **Keep the session branch**: messages are held until the branches match again. Open **Session checkout** from the message box's Worktree control and choose **Use ‹branch›** to accept the new branch, or **Switch checkout to ‹branch›…** to move the checkout back. Switching asks for confirmation, affects every session sharing that checkout, and is refused if tracked files have uncommitted changes or an agent or setup is using the checkout.

Set the project default under **Worktree settings → Session branches · extension only**. Override it for one session in **Session checkout**. These preferences stay in this extension and are not shared with T3 Web.

### Worktree settings and Python

**Actions**, **Creation** and supported **Cleanup** settings save to the T3 service and appear in T3 Web. The worktree directory is a service-wide machine setting. Import `t3.json` actions before running them. A setup action with **Wait for setup** blocks the first message; background actions do not.

**Environment** is extension-managed. For a Python project, enable a profile, choose a directory or unique Conda name, select an environment file or an existing environment to clone, and supply a custom setup command such as `bash ./setup.sh`. Add `.` to editable packages for this checkout’s project. The stable identity belongs to the checkout, not the agent or conversation.

Preparation creates the environment, runs custom setup, installs editables and verifies interpreter/source paths. Failure keeps the prompt and checkout for retry. Use the displayed environment helper or the checkout’s terminal for Python commands; instructions are supplied to agents, but their arbitrary shell commands are not automatically activated. The base environment is never modified or deleted.

The Python profile syncs between this extension’s windows, not into T3 Web. Web-created worktrees need preparation in the extension to use it. Explicit extension removal cleans up only environments it owns.

**Environment cleanup · extension only** is enabled by default. Opening or refreshing Worktrees checks for owned environments left after a checkout was removed, including removal by T3 Web. A 24-hour grace period starts at the first confirmed removal; cleanup happens on a later open/refresh after that period, not on a background timer. Git identity, environment ownership and known activity are checked again before deletion. Moved, registered-but-missing or inaccessible checkouts are retained. Disabling this option retains environments and resets the grace period on the next check.

An already-missing environment only updates its record; it never causes checkout deletion. Sessions and branches remain available. Restoring a checkout reuses its retained named environment or rebuilds one that was cleaned up, then reruns setup and verification. Separately launched Python processes cannot all be detected; disable automatic environment cleanup if you need to keep one running independently. Older records without the required Git identity are retained until the checkout is prepared again.

## Account and usage meters

With **Fork Features: Enabled** on, an account that you named in T3 Code shows that name here. Change it in T3 Code.

**Account & Usage** starts collapsed. Expand it to refresh limits and see the selected provider's reported update time. In **Per account**, when a provider reports more than one kind of limit, click a window's title (Session, Week, Fable, Month…) to fold it; a folded window keeps the lowest remaining share on its title line. Folded windows are remembered. **Pooled** windows are one line each and do not fold. With **Fork Features: Enabled** on, a line on each bar, here and in the status bar's hover, shows how much would be left at an even pace: a bar that ends left of it is used up faster than the time passes. It is missing where the provider reports no reset or length, and for a limit just begun and unused.

The dropdown lists providers (Claude, Codex…). Each combines its own harness account with every account a usage hub configured in T3 (**Settings → Usage providers**, or **Settings → Agents** in fork version 0.1.17-rev.4, such as CLI Proxy) reports for it; T3 VSCode needs no setup of its own. With several accounts, a small dropdown beside Refresh switches between **Pooled** (each window's average remaining, with the soonest account's reset; hover the reset to see which account) and **Per account** (one equal-length bar per account in every window; hover a bar for its email). A harness signed in with an API key reports no limits, so its windows read “unavailable” without an error; a hub that cannot be read still shows its error.

The status bar shows a small provider icon followed by reported session/week/month percentages, such as `S 94% · W 77% · M 72%`. Unreported windows are omitted; a single window uses its full name, such as `Week 77%`, and no reported windows show `Usage unavailable`. Hover for the plan, percentage left, usage bars, and reset dates and times; click the heading there to choose which provider, or which of its accounts, the box and the meter show, or **Automatic** to follow your settings and the active chat. Click to expand Account & Usage for that provider. Use the Command Palette's **T3 VSCode: Configure Status Meters** command or **Status meters** in Account & Usage to choose pooled or per-account meters, follow the focused chat, pin providers or accounts, and pick which windows appear. A pooled meter's tooltip shows one bar per limit, with a segment for each account. **T3 VSCode: Refresh Usage Meters** refreshes the figures immediately rather than waiting for the interval.

### Automatic refresh

Usage refreshes once when T3 VSCode connects and then inherits **Refresh: Default Interval Minutes**, initially 10. Set **Refresh: Usage Interval Minutes** for a separate cadence; fractional values work and `0` disables periodic refresh. Each usage wait adds up to 20% random jitter, so the default means ten to twelve minutes. Explicit values in the deprecated `t3-vscode.usage.refreshIntervalSeconds` setting remain effective until you set a new usage override or reset that legacy value. The legacy minimum of 15 seconds does not apply to the new minute settings.

A refresh makes T3 rescan provider transcripts and re-probe provider instances, which competes with sending a message on the same server:

- A refresh that falls due while a message is being sent or a response is running waits until the session goes idle, which makes a delay far less likely rather than impossible — a refresh already under way cannot be called back. One is forced through anyway once the meters are about five intervals stale, so the meters cannot freeze during a long run.
- While no status-bar meter is displayed, automatic refreshes pause entirely, and the waiting refresh runs as soon as a meter appears. Account & Usage then updates only when you refresh it with its own button.
- An automatic refresh is scoped to what is displayed. With exactly one meter shown it targets that account's provider instance, so the other accounts listed in Account & Usage do not advance on their own; with several meters shown it sweeps every instance. The Account & Usage **Refresh usage** button and the **Check providers** action in provider setup always sweep every instance.

Shared credentials are deduplicated; separate subscriptions keep separate meters.

## Editor chats and drafts

Open the **T3 VSCode** activity bar view. **T3 VSCode: Open New Chat in Editor Tab** creates a fresh conversation in the active editor group, even when another chat is already open. In an editor chat, **+** creates a new chat in the same editor group.

Each chat header has a default-closed **History** picker for switching conversations within that tab, including when the sidebar is on another monitor. It keeps drafts with their conversations and provides search, status badges, collapsed subagents and separate Settled/Archive lists.

Each chat tab retains its conversation and draft. Text, cursor position, references and attachments recover after closing the tab or restarting VS Code; concurrent tabs keep separate drafts. These recovery records belong to the extension and remain separate from T3 web UI drafts. Session selection and input notifications reveal an already open conversation instead of duplicating its tab. Creating another conversation leaves existing editor drafts intact. Double-click the chat header title to rename a conversation. Tab titles follow conversation names and live renames; closing a tab keeps conversations running in other views.

Closing a newly created chat without typing, adding a reference/attachment or sending a message removes that untouched empty conversation after its last chat surface closes. Typing and later clearing still preserves it, as does managing the thread or renaming/pinning it in the Web UI. Preexisting empty conversations stay available.

Prompt and response footers show their recorded date and time in your local timezone. Each assistant run has one timestamped footer on the left. Intermediate assistant messages keep their own Copy and Reply actions on the right. Your timestamp precedes Copy on the right. Hover the time for its full date and timezone.

Use **Fork** at the end of a settled assistant run to continue from that run in a new conversation. Interim answers keep their Copy action; they do not offer a separate fork point. The fork opens in that view and preserves the source conversation; the button is available when T3 supports native forking or its portable history fallback. File links in chat open a native VS Code editor, including links to a line or range such as `src/main.ts#L24-L25`.

### Pull requests on conversations

When a conversation has a linked pull or merge request, its header shows a request label; select it to see linked requests, their state, checks, file and line counts, and change breakdown. **Open** opens the request in your browser; **Refresh** reloads details.

Use **Generate review guide** or **Regenerate review guide** to inspect its stops, file references and questions. A notice identifies a guide for an earlier revision. If credentials are needed, choose **Sign in** where offered, open the verification URL and enter the displayed code; you can cancel while waiting. Otherwise configure credentials on the conversation’s T3 server and refresh. If the repository is not covered by the source-control app, use **Install app**.

## Composer and editing

The composer keeps Markdown as editable text with a permanent grouped toolbar. Links stay as `[text](url)` and backticks stay visible. **Shift+Enter** (or Enter, when your [send shortcut](#send-shortcut) makes it a new-line key) continues lists, **Tab/Shift+Tab** indent or outdent lists, code and multiline selections, and **List assist** enables automatic continuation and numbering repair. Inserting a line into an ordered list repairs the following numbers; Undo first reverses the repair while keeping the inserted line. Right-click a numbered item to continue the list above, start again at 1 or set the number. The button in the corner of a code block turns its line wrap off and on. **Table** in the toolbar puts in a table, and a table pasted from a web page, a spreadsheet or Markdown becomes one. **Tab** goes to the next cell and, in the last one, adds a row; **Enter** makes a new line in the cell, so leave the table with the arrow keys before you send with it, or use the send button. The **+** strips add a row or a column at the end; right-click a cell to add one beside it or to remove the row, the column or the table. Selected text can be wrapped by quotes, brackets, backticks or dollar signs; colon and semicolon remain ordinary punctuation. Paste, code fences, math, IME and autocomplete retain their usual behavior. A small ring and percent immediately left of **List assist** tracks the active thread's context window usage once the provider reports it; hover or focus it for exact token counts, and watch for it to turn to the warning or error color as usage climbs.

Model, effort and permission controls sit inside the composer, with shortcut hints beside Send. Stop appears immediately to its left while a run is working, leaving Send in place. If a supported run does not respond to Stop, **Force stop** appears beside it.

With **Fork Features: Enabled** on, **Stop** asks for a second click within four seconds; turn off **Stop and remove need a second click** in T3 Code's settings to stop with one. The second click ends only what ran at the first one. If something new has started since, such as the next turn or another helper, nothing more is stopped and a message says so; click **Stop** again to stop that too. Pressing **Escape** twice stops the agent too, while the cursor is in your message or answer and nothing else is open or waits for you. With T3 Code fork 0.1.18-rev.1 or later both end only the agent's own work and leave its helpers running; an older T3 Code stops the helpers as well, and Escape does not stop there. While helpers, commands or tasks still run, a bar on the message box names them. Click it to see the list, open a helper, or stop one helper or all of it.

### Queue and steer

While an agent is responding, the send key (**Enter** by default) or the send button queues a follow-up after its turn. **Ctrl+Enter** (Cmd+Enter on macOS) steers the running turn when supported; otherwise the message queues. When the send shortcut already needs Ctrl/Cmd, add Shift to steer: **Ctrl+Shift+Enter** (Cmd+Shift+Enter). When the agent is idle, the send key sends normally. **Shift+Enter** inserts a new line. Queued messages and the current turn's task plan appear above the input. You can edit or cancel queued messages (an answer to a question opens instead of being edited), reorder them by dragging or using the handle's arrow keys, and promote one to Steer. The inline queued-message editor uses the same prompt font size and line spacing as the main message box; previews stay compact and your current draft stays in place. **Send now** on a queued message starts it when the workflow permits, or sends it into the active turn when steering is supported. Stopping generation pauses the queue; **Resume queue** continues it.

With fork features on and a T3 Code that supports it, a queued message is not sent while you edit it, and your own messages after it wait too; agents' messages go on. **Send all** sends the queued messages as one, and its arrow offers **Send mine** and **Send agents'** when both are there. If another window has a message open, **Stop editing** lets it go out as it reads.

With fork features on, the arrow beside the send button has **Save as draft** and **Send at a time…** in a session whose T3 Code keeps drafts. Drafts wait in a list above the message box, where each can be sent, edited, timed or removed; the T3 Code app shows the same list. **Composer: Save as Draft** and **Composer: Send at a Time…** in the Command Palette do the same.

With fork features on, text you have not sent yet is also in the message box of this session on your other computers, in VS Code and in the T3 Code app, when the session's T3 Code supports it. Text you typed there is never replaced: when both have a text of their own, a line above the box asks. Click it to read the other text. **Use both** puts it below yours and keeps what both start with once, **Use the other** keeps your text here as a draft, and **Keep mine** leaves the box as it is. A message with a key anywhere in it, also in a comment or in selected code, and a chat without a first message, stay on this computer. Two tabs of one session keep separate texts.

The first queued message's **Send now** shows its shortcut, **Ctrl ↵** (**⌃ ↵** on macOS), as in T3 Code. **Ctrl+Enter** sends that message now when the message box is empty or focus is outside a text field; on macOS it does so even while you type, since Cmd+Enter is the send modifier there. **Ctrl+Shift+Enter** (Cmd+Shift+Enter) does so while you type too, unless your send shortcut needs Ctrl/Cmd: then that chord steers your message (in an idle session, sends it and opens the next one), and sends the queued one only when the message box is empty.

### Send and close the tab

**Alt+Enter** in an editor tab sends the message, or queues it while an agent works, and then closes that tab. The session goes on and stays in Sessions. With **Fork Features: Enabled** on it is also behind the arrow right of Send. With the cursor at a reference, Alt+Enter opens the reference instead.

### Send and open the next session

In a session where no agent is working, **Ctrl+Enter** (Cmd+Enter on macOS) sends and then opens the next active session in this tab's **History** order, in the same tab, as T3 Code's send-and-next does. After the last one it opens a new chat tab instead of wrapping to the top. Settled, snoozed and archived sessions are skipped; from a subagent or a session outside the active list it only sends. When your send shortcut needs Ctrl/Cmd, use **Ctrl+Shift+Enter** (Cmd+Shift+Enter). In a new chat it simply sends.

### Send shortcut

**Composer → Send Shortcut** (`t3-vscode.sendShortcut`) chooses when Enter sends, as T3 Code's own **Send shortcut** setting does. It applies to every chat tab and to typed answers in question cards, and changes take effect immediately.

| Value | Enter | Ctrl+Enter (Cmd+Enter on macOS) |
| --- | --- | --- |
| `enter` (default) | Sends | Steers while an agent works; in an idle session sends and opens the next session |
| `mod-enter-multiline` | Sends a one-line message; once the message has several lines (start one with Shift+Enter), inserts a new line | Sends a multi-line message; for a one-line message, as in `enter` |
| `mod-enter` | Inserts a new line | Sends |

Shift+Enter always inserts a new line. Whenever Ctrl/Cmd+Enter is the send key, **Ctrl+Shift+Enter** (Cmd+Shift+Enter) steers, or sends and opens the next session. The hint beside Send shows the keys for the current message. With suggestions open, Enter or Tab still picks one.

### Answering questions

With **Fork Features: Enabled** on, a question and your answer stand together inside a yellow line. The tab **Answer** is the answer to the question, **My message** your ordinary message; each keeps its own text and undo, also when you go from one to the other and back. Undo takes a pasted picture out of an answer again and brings back one that went with the text; other files you remove with their **×**. A card with several questions shows one at a time, with a tab for each. **+ note** beside an option takes your words on that option, with formatting, pictures and files; notes are sent with the answer, also for options you did not pick. The arrow at the left hides the card, and **Dismiss** asks before it closes the question for good. Paste or drop pictures and files on the answer field. While you are in that field, **Cite** on selected text puts it into the answer. The arrows button opens the question in a large window over the chat, or in an editor tab from the side bar. Drag its title to move it, an edge or corner to resize it, and the line between text and answers to share the space; a double click on the line brings the standard back. **Maximize**, or a double click on the title, fills the tab, and **Restore** goes back to the size before. In a narrow tab it always fills the tab. **Move to a window of its own** takes the question out of the tab into a separate VS Code window, which you can put on another screen; it closes when the question is answered, and after a restart of VS Code the question is in its chat again. **Back to the card** and **Fold to one line** keep what you typed. **Dismiss** and the tabs of several questions are above the answer field. **Question Opens As** (`t3-vscode.questionOpensAs`, Card) lets a new question open as one line above the message box, as the card or in this window. The window opens by itself once for each question, only in the tab you are using, and never while you write. What you wrote and chose stays with the question when you reload the window, move the chat or dismiss the question. Files are uploaded only when you submit, and stay until the window closes or reloads; after that the card names each one to attach again. When a question closes with your answer still here, a line under it offers **Copy text** and **Delete**. If a send got no reply, the card says that it may have arrived. If you change the same answer in two places, the second card says so and keeps what you typed until you submit it or choose **Discard my change**. If the server can open closed questions, **Answer after all** brings it back, and your answer goes out as a message. A question with an answer of yours keeps this card when you turn Fork Features off. Answers are kept for 90 days.

When an agent asks a question, its card appears above the message box. Pick options, type your own words, or do both, then choose **Submit answers**; picking an option only selects it, and a second click takes it back. Your words stay whatever you pick, and both are sent. A question never takes the message box, the cursor or the focus from you. It opens by itself only while the message box is empty and you did not just type; else it waits as a closed yellow row with the question above the box until you choose **Answer**. Click the row again, or press Escape in the card, to go back to your message with the cursor where it was. What you typed stays in both. With several open questions each has a row, and one that comes later never replaces the one you have open. A message you send meanwhile is queued. Number keys **1**–**9** pick that option, as in T3 Code, whenever focus is outside a text field, for example after clicking the card or the conversation. They answer the question you last focused, or the first one with options, which shows the numbers beside its options. In the message box or an answer field, digits stay text; there **Alt+1**–**Alt+9** pick an option. Letters typed on an option go into the answer field. The send shortcut submits a typed answer.

With fork version 0.1.17-rev.4, the card also shows what the agent added to decide by, such as text, pictures or a page, and its replies to what you asked meanwhile.

An answered question becomes one button in the chat, with the question and what you answered. Click it to open the card as you answered it, with the choices, your notes, your words and the pictures; nothing in it can be changed. **Escape** or **Close** goes back. Rest the pointer on the button to copy the question with its answer. Where the agent went on before you answered, the question says **Asked here, answered later**: **Go to the answer** leads to it, and **Go to the question** in the opened answer leads back.

### Slash commands and file suggestions

Type `/` for the current provider's commands and skills, or `@` to find files in the conversation's workspace. Arrow keys navigate suggestions; Enter or Tab inserts one. `/model` opens model search, and `/usage-limits` expands **Account & Usage** in the session manager for that provider. On a machine running T3 Code 0.1.11 or later, `/side` or `/btw` followed by a question starts a side chat (see **Side chats**); on older servers they say the server needs updating.

With fork features on, a row above the `@` list shows only **Files** or only **Sessions** (this chat's side chats). Typing does the same: `@:file` or `@:session`, a space, then what you look for; `@:` lists the filters. **Left** and **Right** go from filter to filter, **Up** and **Down** through the list. Projects of other connected machines are in the list with the machine's name. With a second machine connected and T3 Code fork 0.1.18-rev.3 or later, choose the machine at the right end of the row, or type `@:file{` and pick it. The list then searches the same project there. The chip names the file and its machine. When you send the message, the agent gets a copy of the file as it is then, with the machine and the full path. A folder or a file that is too large is not copied: the chip says **path only**. The machine must be connected when you send; otherwise the message stays in the box.

### Side chats

A side chat asks a side question without derailing the conversation. Start one with `/side <question>` or `/btw <question>` (after a **Replying to** chip, the reply goes with the question), or with **Start side chat** in the thread menu. It copies the conversation up to its last finished reply and opens in its own tab beside the main chat; that copied history folds into one row at the top, and the message rail lists only the side chat's own messages. **Side chat of · …** returns to the main chat, and **Add to main chat** (once the side chat has a message) puts a chip for it into the main chat's message box; `@` there also suggests the conversation's side chats. The next message then tells the agent about that side chat. Side chats appear first under their conversation in Sessions, and the conversation shows when one needs your input. Closing a side chat you never used deletes it, unless its message box holds a draft. Archiving or deleting the conversation also archives or deletes its side chats, except one still waiting on delegated work. Side chats cannot start side chats, and subagents cannot start them. They need a machine running T3 Code 0.1.11 or later; on older ones **Start side chat** is shown disabled with the reason. With **Fork Features: Enabled**, **Turn into a session** in a side chat's menu makes it an ordinary session, on machines that support it; its open tab and draft stay.

## Models

The model picker browses configured provider instances and Favorites. Search finds visible models across every provider using T3's fuzzy matching, and stars save favorites across extension sessions. **Manage models** lets you show/hide models and reorder them by dragging the six-dot grip or pressing Alt+Up/Down on it; provider counts reflect the visible list. Saved visibility also applies to search and Favorites, and explicitly enabled legacy models retain their configured position. Arrow keys navigate results; Enter chooses a model and Escape closes the picker. The effort control next to the model selects its advertised levels; models without that capability omit it. Models that advertise a service tier or fast mode (for example Codex Fast/Ultrafast) also get a **Speed** control; a tier above Standard is marked with a bolt because it costs more per request. With nothing chosen it shows the server default. The visible Code/Plan toggle has been removed.

By default, favorites, visibility and ordering are saved in VS Code. Configure them with the picker's stars and **Manage models** controls. Custom models continue to come from the conversation's T3 server.

Enable **Fork Features: Enabled** (`t3-vscode.forkFeatures.enabled`) under **Connection** in native Settings to use shared model preferences when the connected server supports them. This setting is off by default and only applies to the mt3 fork. The picker reads the conversation's server settings, and changes also apply on other connected, supported fork servers with the same provider instance and driver. Each machine retains its own extra models in its order. Official T3 Code and unsupported servers continue using VS Code's saved preferences. Turn the setting off at any time to return to those saved preferences.

## References, citations and attachments

Select text in a file and press **Ctrl+K** (**Cmd+K** on macOS), or choose **Reference Editor Selection** from its context menu, to insert a compact reference such as `@README.md:43-46` at the last-used chat's prompt cursor. **Alt+K** remains available. The shortcut preserves existing prompt text and includes the exact selected text, including unsaved changes, when you send; removing the inline reference omits its snapshot. With **Fork Features: Enabled** on, the menu entry is called **Add to Chat**: without a selection it adds the whole file, and in the Explorer it adds the chosen files and folders. If no chat is open, the shortcut opens an editor chat; browsing sidebar usage preserves the last focused editor target.

In a PDF tab, mark words and press **Alt+K**. When the PDF was made from LaTeX and its source is on this computer, near the PDF or in the workspace, the reference is the line of the `.tex` file, such as `@main.tex:5`; otherwise it is the PDF with the marked words. Without marked words it is the whole PDF. In LaTeX Workshop's PDF viewer, press **Ctrl+C** first and then **Alt+K**, as that viewer gives its words only to a copy by hand; a message then shows the first words that were added. If the clipboard already had the same words, the extension cannot tell that you copied them again: it adds the whole PDF, and a message says to mark one word more or less. In other viewers, a text that was in the clipboard is still there afterwards; a copied picture is not. The reference of a PDF also names the page. Words that go over several pages get a range, such as `(pages 3-4)`. The line of a `.tex` file stands without a page. When no page is found, as in a scanned PDF, or several places have the words, the words are added alone; mark more of them in the second case.

A PDF attached to a message opens in VS Code when you click its name, wherever the session runs, and **Alt+K** quotes from it: `@"notes.pdf (page 3)"` with the words, with the page and never with a LaTeX line. The quote goes to the chat you used last when you press the key. If that chat is closed before the page is found, nothing is added and a message says so. The copy on this computer goes when no tab shows it and you have not opened it for a week. A new VS Code shows PDFs itself (1.151 does). An older one needs an extension for them, such as LaTeX Workshop; without one the PDF opens in your browser.

Select text in an assistant or user message, right-click and choose **Quote**. The quote/comment box opens; drag its edge to move it and the lower right corner of its text field to resize it. Save with or without a comment to insert the reference at the last prompt cursor position, replacing selected prompt text when present. Cancel leaves the draft unchanged. Then Ctrl/Cmd+click the inline reference, or click the pencil on its label, to edit the comment; a click on the words of your comment lets you change them right there; **Alt+Enter** opens the reference at the cursor. A plain click on an inline reference only moves the caret, so its text can be edited by hand. Removing the quote chip also removes its inline references, and deleting an inline reference prevents that quote from being sent. Quotes keep their T3 source link and readable text when sent; saved source links can reopen and highlight the source message. With **Fork Features: Enabled** on, the entry is called **Cite** and inserts the text at once, into the answer when you are writing one. The pencil on its chip adds or edits the comment, and a click on the chip, or on the quote in a sent message, goes back to the source. References and drafts stay with their own conversation and view.

A link in the message box, `[words](address)`, shows as its words. A click opens it: a web address in your browser, a file in VS Code. **Ctrl+click** (**Cmd+click** on macOS), or moving the cursor into it, shows its Markdown to edit. What is sent and copied stays the text that you wrote. A web address is a link too as soon as the cursor has left it. Paste an address over marked words to make those words the link; **Ctrl+Shift+V** (**Cmd+Shift+V**) replaces them instead.

Inline references in the message box — files, images and quotes alike — open with **Ctrl+click** (**Cmd+click** on macOS); hold that key and the caret becomes a pointer. An image label also opens with a plain click on its number. Elsewhere a plain click only moves the caret, so a path can be retyped by hand to reach a file the `@` suggestion list will not offer, such as a gitignored one.

Paste an image into the message box, drag files onto it, or use its paperclip to choose files from anywhere on the local machine. Image thumbnails appear in drafts and sent messages. Paste, drop and file selection insert a stable image/file reference at the cursor so the provider receives its position in the paragraph. An image stands in the text as a short colored label, `[Image 1: close button]`. Select words before you paste, drop or attach an image to use them as its description; text that a label cannot hold as it is, such as several lines, more than 4,000 characters, brackets or a file or quote reference, stays where it is and the label follows it. Without a selection the label has the filename, or only the number for an image without a name of its own. A batch uses the selection for its first image. Click the words to change them right there; **Enter** or **Escape** takes you back to the text. A click on the number, the pencil or a double click opens a window with a larger field, **Replace picture…** and **Remove**. An image pasted over a selected label keeps the words. When you cut or delete a label, its picture goes with it; when you select everything first, the pictures without a label go, too. Undo brings them back. **Cut Takes Pictures** (`t3-vscode.cutTakesPictures`, on) turns this off, and two more settings below it choose the kind of picture. A label that you copy or cut is text: pasted back in the same message it is the same image again, and in another chat it stays text. To take the image itself along, click its thumbnail and choose **Copy image** in the preview (Ctrl/Cmd+C there does the same), then paste it. The number belongs to the image: it stays when you undo, cut and paste or remove another one. When you send, images are numbered 1, 2 and so on in the order of the text. If you remove an image, the words you gave it stay as plain text. Click an image thumbnail for a floating preview. With **Fork Features: Enabled** on, sent pictures stand in one row and have one size, and **Add to chat**, in a picture's menu and in its large view, puts any picture of the conversation into your message or answer. Attachments can be sent without additional text and remain attached through Queue and Steer. T3's attachment limits apply, and a failed upload must be removed and attached again before sending. In **Full access**, as in T3 Code, a file chosen with the paperclip that is over the upload limit is inserted as a link to its local path instead, so the agent can read it from disk. This needs a conversation on this computer's server; on another machine, in other permission modes, or when a managed policy denies Full access, the file is refused as before. Pasted and dropped files carry no local path, so they keep the limit. With fork features on, right-click a picture of the conversation and choose **Cite** to put it into your message and describe it. **Describe New Pictures** (`t3-vscode.describeNewPictures`, off) asks for the description of every picture you add.

Right-click a small picture in the message box to name it here in the text, edit its description, replace it or copy it. Type `@` and its number to name it again. After its ×, undo brings the picture and its label back together.

## Reading the transcript

With **Fork Features: Enabled** on, the button at the right end of the row below the message box sets **message columns** and the width of the lines for this tab. The newest messages are in the last column, above the message box; the columns before it show what comes before, and all scroll together. Pictures, diagrams and pages stand whole in one column; a line in the other one says where they are. A column has at least 40 characters, so a narrower tab shows fewer columns, and your number comes back with the room. **Use for all chats** makes your choice the default.

With **Fork Features: Enabled** on, rest the pointer on a picture or diagram to see it larger; Escape, a click or moving away closes it. A page does the same with an mt3 version newer than 0.1.18-rev.16: it grows where it stands and keeps what you typed, and once you click, type or scroll in it, it waits until the mouse has left and come back. **Open large** below a page fills the view with it, and the page keeps running.

Conversation spacing stays compact without changing text size or line height. Assistant prose, including early answers and progress updates, remains visible; only typed thoughts and tools fold into timed groups. Each message or steer separates those groups. The active run has one Assistant header and a status-only Working header that pins while scrolling, then disappears when the run finishes.

Chat and command text use the theme's editor foreground for stronger contrast, while secondary labels retain the theme's secondary color. Thought process entries start collapsed; consecutive commands and tool activity appear inside a closed summary that you can expand for details.

Without Fork Features, or by default with them, a chat is one column at every editor size.

Use the message rail to preview and jump through past prompts and responses with the pointer, mouse wheel or keyboard. **Latest** returns to the live end. **T3 VSCode: Message Navigation** in native Settings offers **Left**, **Right** and **Off**, with Left as the default. Jumps are instant and preserve the composer draft; returning to the bottom resumes following streamed replies.

### Update pages

An agent can keep a page about one topic of a session, such as its plan or its results. This needs mt3 0.1.18-rev.6 or newer with **Figures and updates** on in the settings of the session's machine.

- A link to a page in an answer opens it in an editor tab. Opened again, the same tab shows. The tab is back after a restart of VS Code.
- Open a session in **Sessions** with its arrow: the group **Updates** lists its pages. **new** marks a page you never opened, **changed** one that changed since you last did.
- The page says when it was last changed, and marks the sections that are new to you. It follows changes while it is open.
- **Settle** puts a page into **Settled** in that group, **Open again** brings it back. The button beside it copies the page as Markdown.

Earlier versions of a section, the order of pages and deleting one are in mt3 itself.

### MCP Apps

Supported MCP tool results can appear as interactive apps in the transcript. Follow the app's controls; VS Code asks before a tool write, message or file download. Open links by clicking inside the app. If an app fails, its ordinary tool output remains visible and **Show app** retries it.

### Markdown, media and math

Code in messages has the colors of your VS Code theme. The button below a table copies it as Markdown, CSV, HTML, a form for chat apps, or a picture. **Show code** above a diagram shows its source. When **Pseudocode** is on in the T3 Code settings of the session's machine, algorithms in LaTeX are drawn as a paper prints them; **Show code** works there too.

With mt3 0.1.18-rev.6 or newer and **Figures and updates** on in the settings of the session's machine, numbers that an agent writes as a figure are drawn. Rest the pointer on a figure, or focus it and use the arrow keys, for its values. Click a name to hide or show it, in a figure with lines or bars. **Table** shows the numbers, **Show code** the source, **Copy code** copies the source and **Open large** opens a larger view. A figure can also be a map, a histogram, a box plot or several plots in one. One that cannot be drawn, or whose numbers are in a file, says why and shows its source.

Longer text in answers, your own messages, question cards, plans and update pages has even edges on both sides. Tables, headings, code and paragraphs with line breaks of their own stay as they are. Copying, searching and quoting give the same text either way. Turn **Justified Text** off in native Settings for uneven right edges.

Markdown images, video/audio, Mermaid diagrams and T3's `html_render` graphics render inside the transcript. HTML graphics keep their interactions and adapt to the native theme inside a sandbox. Inline math supports `$...$` or `\(...\)`; display math supports `$$...$$` or `\[...\]`, including matrices and aligned equations. Wide display equations scroll horizontally inside the message; click or keyboard-activate an equation for a floating preview. Right-click a rendered equation to copy **LaTeX**, **LaTeX with delimiters**, or **MathML**; MathML is useful for equation editors. Math fonts and the diagram renderer ship locally with the extension.

### Response diffs

A response with file changes shows one expandable changed-file summary with folders and additions/deletions. The summary also shows the current branch of the checkpoint checkout; Git does not record which branch was active when the response ran. Saved manual edits made before the response are excluded and are not listed. Responses with no agent changes, or without a reliable pre-message snapshot, show no changes box. Clicking a file opens VS Code's read-only diff editor for that turn's saved before/after snapshots. Earlier turn diffs remain unchanged by later edits or commits. This uses checkpoint files in the local T3 workspace; binary files cannot be expanded as text.

If you later use "Apply files" to merge a subagent's worktree changes into this checkout, a "Merged from subagent" group appears on the turn the merge landed on (with a source → destination branch chip and file counts), even if that turn made no agent changes of its own. Those merges are applied to the working tree, not committed; clicking a merged file shows the recorded merge patch read-only, since no "before" snapshot is kept for a merge. Merges applied before this feature was installed are not shown.

Right-click selected assistant or user message text for **Copy as plain text**, **Copy as Markdown** or **Quote** (**Cite** with Fork Features). Quote opens the optional-comment editor; there is no floating selection button. After clicking elsewhere, right-click the same source again to recover that passage. A new selection replaces the saved passage; switching sessions clears it. Equations keep their own context menu.

### Edit from here and restoring files

A user message with a ready checkpoint shows **Edit from here** and **Restore files to this point** below it. **Edit from here** is conversation-only: confirming rewinds the chat to just before that message and returns its text to the composer draft, above anything you have written since (not its attachments or inline references); nothing on disk changes. It needs a rollback-capable provider and no response currently running, and leaves a dimmed "N messages rewound" row at the end of the transcript until a later turn completes or you dismiss it — that row keeps its own **Restore files to this point** link.

**Restore files to this point** is separate and always available once a checkpoint exists, whether or not you rewound. It opens a panel listing every file touched since that checkpoint, tagged `agent`, `you` (your or another tool's edits, including new untracked files) or both, with a dry-run verdict — "keeps cleanly" or "conflicts" — for files with your edits, each with its own **Keep mine** checkbox (checked by default) and an **Open diff** link. **Restore and keep N files** restores to the checkpoint and re-applies your kept edits; **Restore everything** discards them; **Cancel** does nothing. A kept edit that cannot re-apply leaves the checkpoint's version in place and saves your version beside it as `<path>.yours`, reported in the result row with a **Compare** link — no Git stash is created. Restoring refuses to run while that conversation (or another one sharing the same checkout) has an active response.

## Find in session

Click **Find in session** or press **Ctrl/Cmd+F** inside a chat to search its complete recorded text. Matching words are also highlighted inside the messages and code while search is open, with a stronger highlight for the current occurrence. Each occurrence has its own result row with the same font size and line spacing as chat. Case, whole-word and navigation controls share the search row; Filters stays open while you adjust sources, figures/code/equations/files, context or order. Content filters combine as alternatives and intersect the selected sources. Search scans older history, reveals matching collapsed activity and keeps the draft intact. LaTeX source and attachment filenames are searchable; image pixels and the contents of embedded HTML pages are not. Very broad searches retain up to 20,000 navigable matches and show the total count.

The results disclosure collapses search to a floating bar with a **› N results** row, leaving no empty pane. The layout icon switches Above/Side and expands directly to Side from the collapsed bar. Narrow editors automatically stack results above chat and restore Side when wide enough. Results can be resized; layout, context, ordering and height are remembered per workspace.

Select **Message text only (progressive)** in Find to stream compatible plain-query results from T3 as they arrive. Clear it to search with the existing full-history scanner, including attachment filenames and advanced filters.

## Scheduled tasks

**Tasks** lists the selected project's scheduled work, including independent tasks with no parent conversation. With one project, the list starts directly at **TASKS**; a project selector appears only when multiple projects are available. The chat header's **Scheduled** button lists only tasks with a known origin in that session. Existing tasks whose origin T3 does not record remain in the project list as **Origin unknown**; result destinations are not treated as proof of origin. Origin associations created by this extension are saved locally in VS Code, scoped to server/project/task.

Click a task to edit it on a secondary sidebar page. Choose its model, advertised effort, prompt, schedule, result destination and enabled state. Model changes apply only to the task. Models with a speed option also get a **Speed** select, whose **Server default** entry leaves the speed unset. New tasks use advertised **GPT-6 Luna / Low** when available, at Standard speed unless `t3-vscode.scheduledTasks.defaultSpeed` is `inherit`; otherwise choose a model explicitly. **Save task** updates future runs and returns to the list; **Run now** is separate. **Back** retains the task draft, and **Cancel** discards it. Unsupported newer schedules stay visible with enable/run controls, but require T3 Web for full editing.

Fork version 0.1.17-rev.4 pauses a session's repeating tasks while it is settled. The list and the editor say so, and settling a session here offers **Keep running**.

When a task runs a script first to decide whether a timed run starts, the editor shows it under **Runs a script first**; hover over it for the full text. It moves with the task when you change the result session or the workspace. Edit it in T3 Code.

For a one-time task, choose **Once** and set **Run on**. For a webhook task, choose **Webhook**, add any filters (all must match), and save to create the endpoint. Reopen the task to copy an available public endpoint, rotate its token or inspect **Recent deliveries** and their details. Rotation invalidates the old URL; a public URL requires a T3 Connect link. Policy blocks appear in the task editor.

## Install a local VSIX

For building from source, see [Development and testing](development.md#build-a-vsix).

In the VS Code window/profile where you want to use it, open **Extensions → ⋯ → Install from VSIX…**, choose that file, then reload the window if prompted. For an isolated preview installation, the CLI example uses separate user, extension and shared storage:

```sh
code --user-data-dir /tmp/t3-vscode-preview/user-data --extensions-dir /tmp/t3-vscode-preview/extensions --shared-data-dir /tmp/t3-vscode-preview/shared-data --install-extension ./target-installer/t3-vscode-<version>.vsix
```

The installed extension normally discovers your already-running T3 service under `~/.t3`. Leave **T3 VSCode: T3 Home** empty to use that default; an explicit setting or `T3CODE_HOME` overrides it. Packaging does not install the extension or start a server.

Time display follows **T3 VSCode: Time Format** in native VS Code settings: **Automatic** uses the webview locale default, while **12-hour** and **24-hour** override it across timestamps and tooltips. Automatic does not necessarily match a customized operating-system clock.

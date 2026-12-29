# T3 VSCode

> [!CAUTION]
> **Unofficial. Not made by T3 Tools.** This extension is made by [busFred](https://github.com/busFred). It is not affiliated with, endorsed by, or maintained by T3 Tools, Inc., who make T3 Code.

A VS Code extension for a [T3 Code](https://github.com/pingdotgg/t3code) server that you run yourself: workspace sessions and agent chat in editor or sidebar tabs, beside your code instead of in a browser. Colors follow your VS Code theme.

**It works with the official T3 Code.** The author also keeps a [fork of T3 Code](https://github.com/busFred/myt3code). **You do not need that fork**, and nothing here asks you to switch. What was made for the fork is off until you turn it on in the settings; see [Which T3 Code](#which-t3-code).

Install it from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=hungtienhuang.t3-vscode); each version is also a [GitHub release](https://github.com/busFred/t3-vscode/releases) with its VSIX.

## In the editor

Captured from the extension in an isolated VS Code window with synthetic conversations.

![T3 VSCode with workspace sessions, rendered cross-entropy equations and a comparison table](docs/screenshots/math-and-sessions.png)

*Sessions beside the conversation. Equations, tables and code render in the editor tab.*

![A response's changed-file summary in chat beside VS Code's side-by-side diff editor showing the agent's edit to trainer/metrics.py](docs/screenshots/response-diff.png)

*A response's agent-only changes, opened in VS Code's read-only diff editor.*

![Find in session showing five highlighted matches for "gradient" above the conversation](docs/screenshots/find-in-session.png)

*Find in session searches the whole recorded conversation.*

![The model picker listing Codex and Claude models with a starred favorite, above the effort and permission controls](docs/screenshots/models-and-effort.png)

*Any model the server advertises, with its effort and permission mode.*

![A Mermaid training pipeline and an interactive experiment comparison inside T3 VSCode](docs/screenshots/diagrams-and-graphics.png)

*Mermaid diagrams and T3 HTML graphics render in the transcript.*

![The sidebar task editor with a name, prompt, model, reasoning effort and a daily schedule](docs/screenshots/scheduled-tasks.png)

*Scheduled tasks get their own model, effort and schedule.*

![Selecting assistant text and commenting on a quote in T3 VSCode's light theme](docs/screenshots/quotes-and-code.png)

*Quote a passage and comment on it; the reference lands at your prompt cursor.*

## What you get

| | |
| --- | --- |
| Sessions | Workspace-scoped projects, threads and subagents; rename, pin, settle, archive. |
| Chat tabs | Reorder conversations in T3 Chat or move them between the sidebar and editor. Each tab has its own draft and History picker. |
| Rich transcripts | Markdown, code, tables, images, media, Mermaid, T3 HTML graphics, KaTeX math. |
| Code-aware prompts | Ctrl/Cmd+K inserts a file reference; **Cite** quotes a reply; `@` files, `/` commands. |
| Agent control | Server models, effort and permission modes, Stop, queue and steer, approvals. |
| Review | Agent-only response diffs in VS Code's diff editor; full-history **Find in session**. |
| Usage and tasks | Status-bar account meters; a Tasks tab for T3 scheduled work. |

## Which T3 Code

| | Official T3 Code | busFred's fork, `myt3code` |
| --- | --- | --- |
| What it is | The original, by [T3 Tools](https://github.com/pingdotgg/t3code) | An [unofficial personal fork](https://github.com/busFred/myt3code) that follows the official stable releases |
| What to do here | Nothing. This is how the extension is set up | Turn on **Fork Features: Enabled** (`t3-vscode.forkFeatures.enabled`) under **Connection** in the settings |
| What you get | Everything under [What you get](#what-you-get) | The same, plus the list below |

**Fork Features** is off by default. It adds what the fork's server offers for it:

- Sessions grouped by project, with those that wait for you on top, and named sections.
- T3 Code's workspaces, and worktrees as a tree.
- Models, machines and unsent text shared between your computers.
- Drafts, sending at a set time, and more ways to send queued messages.
- Question cards with an answer and a message of your own side by side.
- Messages in several columns, and larger pictures when the pointer rests on them.
- Moving a chat to another machine or to a new worktree, and turning a side chat into a session.

With an official server, those that need the fork stay hidden even when the switch is on. If you connect to the fork without the switch, only what its server does by itself is different: a question shows the text and pictures the agent added to it, and a settled session's repeating tasks pause. The [fork's README](https://github.com/busFred/myt3code#readme) says how the two versions differ. Both are maintained, and neither replaces the other.

## Get started

T3 Code and its agents are separate applications you install and run yourself. These steps are for the official version; the [fork](https://github.com/busFred/myt3code#install) has steps of its own.

1. Install the official T3 Code CLI — [installation guide](https://github.com/pingdotgg/t3code/blob/main/docs/user/install.md).
2. Run `t3`, then connect a provider in its **Settings** (**Providers**; in the fork, **Agents**).
3. In VS Code, open the **T3 VSCode** view and choose **Retry connection**.

Pairing with the local server is automatic. Running T3 as a [background service](https://github.com/pingdotgg/t3code/blob/main/docs/user/background-service.md) is optional; if connection fails, **Connection details** names the failed stage.

## Scope and limitations

- Alpha. Linux is the first verified platform.
- Other machines can be added by pairing link (**T3 VSCode: Add Environment from Pairing Link**). Their sessions for the same repository appear in Sessions; starting sessions, checkout actions, saved-turn diffs and file restore are not yet available there. See the [user guide](docs/user-guide.md#other-machines).
- Specialized tool previews and interactive checkpoint restore remain later work; rendering is not full web-app parity.
- No embedded terminal, and moving a chat between windows is unverified.

## More

- [User guide](docs/user-guide.md) — setup, every setting, how each feature behaves.
- [Feature history](docs/feature-history.md), [changelog](CHANGELOG.md) — what changed, by version.
- [Development and testing](docs/development.md) — build, debug, verify.
- [Publishing](docs/publishing.md) — version policy and release procedure.
- [Support](SUPPORT.md) — reporting bugs.

### Documentation map

The user guide is authoritative for current feature behavior; the feature history is authoritative for when each behavior shipped and for in-progress/unreleased work; the architecture doc is authoritative for the host/webview design and milestones. `docs/mockups/*` are design explorations made before or during implementation, not records of current behavior — each mockup file says whether and how it was implemented.

[MIT licensed](LICENSE). T3 Code is a mark of T3 Tools, Inc.; this extension names it to say what it works with. T3-derived code keeps [its upstream notice](vendor/LICENSE.t3code); bundled dependencies keep their own.

# Changelog

## Unreleased

### Added

- **An attached PDF opens in VS Code:** click its name in a message, in the text or in an answer. Mark words and press **Alt+K** to quote them, such as `@"notes.pdf (page 3)"`. This also works when the session runs on another computer. A new VS Code shows PDFs itself; an older one needs an extension for it, or the browser opens, as before.
- **A page in the chat shows larger when the mouse rests on it**, like a picture. It is the same page, so what you typed stays. The chat stands still under it while the agent goes on, and catches up when you leave. While you click, type or scroll in it, it keeps its size until the mouse has left and come back. This needs **Fork Features** and the mt3 version that follows 0.1.18-rev.15; with an older one **Open large** stays the way.
- **Alt+K** in any PDF adds the page of the marked words. Words that go over several pages get a range, such as `(pages 3-4)`. When the LaTeX source of the PDF is found, the reference gives its lines instead. When no page is found, or several places have the words, the words are added alone.

### Changed

- **Workspaces** is hidden in every window with a single project, also when a workspace opened it. **T3 VSCode: Open Workspace…** in the Command Palette still lists all workspaces. It can now make one with **New workspace…**, and offers **Edit** when you choose the one that is open.

### Fixed

- A page in the chat keeps what you typed in it when you scroll away and back, or when the window gets too narrow for two columns. This holds for the page you clicked into last.
- **Alt+K** on the same words of a PDF a second time adds the words again. Before, it could add the whole PDF. In LaTeX Workshop's viewer it still does when the clipboard already had these words; a message then says to mark one word more or less.
- With several columns, the chat no longer jumps back to a button you clicked after you scrolled away from it.
- A chat that stands at its newest message stays there when many messages arrive at once. Before, it could stop some way above it.
- The filter **Only those complete on this computer** in **Workspaces** also hides the open workspace when a project of it is missing.

## 0.3.34

### Added

- **The usage window of the bar at the bottom can show one account.** Click its heading: below a provider with several accounts stands each of them. The numbers in the bar follow. If the account is gone, **Automatic** takes over until it is back.

## 0.3.33

### Changed

- **A link by pasting also in the answer to a question and in a note on an option:** mark words, paste an address, and the words become its link. One undo brings the words back.

### Fixed

- Files added to an answer stay in the order in which you added them. Before, a small file could end up in front of a larger picture. The same goes for pictures you put into the message box with **Cite**.

All of this needs **Fork Features** (Settings → Connection), which is off unless you turned it on.

## 0.3.32 — Release

The first version on the release channel since 0.3.15. Coming from there, you also get everything listed below for 0.3.16 to 0.3.31.

### Fixed

- The last line of a paragraph takes in a word that nearly fits, instead of leaving it alone on the next line.
- The text of an option in a question card no longer jumps once when the card opens.

## 0.3.31

### Machines in the bar at the bottom

- **An icon left of the usage shows how your other machines are.** It is a bare icon while all is well, and says what is wrong when a machine needs you: away for more than 30 seconds, no longer signed in, or on an older version than the others.
- **Rest the mouse on it** for the details: when the machine was last seen, how many of its sessions wait for it, and which machines are connected.
- **Check now** asks every machine for an answer. **Ignore until it is back** keeps the bar quiet about a machine you turned off yourself.
- It shows only if you have other machines. To hide it, right-click the bar.

### Fixed

- The details of a machine showed the T3 Code version of the day you added it, not the one it runs now.

## 0.3.30

Works best with mt3 0.1.18-rev.11. Older versions and official T3 Code work as they did with 0.3.29.

### Answered questions

- **An answered question is one button in the chat**, with the question and your answer. Click it to open the card as you answered it: choices, notes, your words, files and pictures. Nothing in it can be changed.
- **Where the agent went on before you answered**, the question says so and has **Go to the answer**. The opened answer has **Go to the question**.
- The words that T3 Code adds for the agent no longer stand in the chat, the queue, search or a copy.

### Links

- **Paste a web address over marked words to make them a link.** Ctrl+Shift+V (Cmd+Shift+V on macOS) replaces the words instead. This works in the message box, not yet in answers and notes.
- A web address you type or paste shows as a link.

### Figures

- **New kinds of figures**: maps, histograms, box plots, points, log axes and several plots in one. **Table** has a table for each plot.
- A figure whose numbers are in a file says so and shows its source.

## 0.3.29

Works best with mt3 0.1.18-rev.6. Older versions and official T3 Code work as they did with 0.3.28; what they lack stays hidden.

**Figures** and **Updates** need that version on the machine of the session, with **Figures and updates** on in its settings. **Even edges** work with every version.

### Figures

- **Numbers an agent writes as a figure are drawn**, black on white as in a paper. Rest the pointer on it for the values, click a name to hide or show it.
- **Table** shows the numbers, **Show code** the source, **Open large** a larger view.
- A figure that cannot be drawn says why and shows its source.

### Updates

- **Pages an agent keeps about a topic** open in an editor tab, from a link in an answer or from the new group **Updates** below an opened session.
- A page marks what is new since you last read it, and follows changes while it is open.
- **Settle** puts a page away, **Open again** brings it back.

### Reading

- **Longer text has even edges on both sides**, as in a book. Long words may be divided. Copying, searching and quoting give the same text as before. To turn it off: Settings → Reading → **Justified Text**.

## 0.3.28 — Prerelease

Works best with mt3 0.1.18-rev.5, the unofficial fork that was called T3 Code before. Older versions and official T3 Code work as they did with 0.3.27; what they lack stays hidden.

**Move to a window of its own** and **Maximize** belong to the large question of **Fork Features** (Settings → Connection), which is off unless you turned it on. Everything else is for everyone.

### Questions

- **Move to a window of its own:** the question leaves the tab for a separate VS Code window, for example on another screen. It closes when the question is answered.
- **Maximize** and **Restore** for the large question, also with a double click on its title.
- **The tabs of several questions** stand near the answer.

### References and quotes

- **Words of a PDF:** mark them and press **Alt+K**. When the LaTeX source is there, the message names its line, otherwise the PDF and the words. In LaTeX Workshop's viewer press **Ctrl+C** first.
- **The box for a quote's comment** can be moved and resized.
- **The pencil of a label** is always there, not only under the pointer.

### Icon

- The extension has an icon of its own: t3 in front of an M, above the ribbon.

### Documentation

- The README opens with a clear notice that this extension is unofficial and not made by T3 Tools.
- The README says which T3 Code the extension works with: the official one and the unofficial fork mt3. The fork is not needed.

## 0.3.27 — Prerelease

Works best with T3 Code fork 0.1.18-rev.4. Older fork versions and official T3 Code work as they did with 0.3.26; what they lack stays hidden.

**Unsent text on all your computers** and both points under **The @ menu** need **Fork Features** (Settings → Connection), which is off unless you turned it on. Everything else is for everyone.

### Message box

- **Tables.** Put one in with the new button, or paste one from a web page, a spreadsheet or Markdown. **Tab** goes from cell to cell and adds a row at the end, **+** at the edges adds a row or a column, and a right-click on a cell adds or removes them.
- **The words of a picture's label and your comment on a quote** are edited right in the text. The pencil or a double click opens the larger field.
- **Numbered lists close their gaps** when an item goes or moves. A right-click on a number continues the list above, starts again at 1 or sets the number.
- **Right-click a small picture** to name it here in the text, edit its description, replace it or copy it. **@** and its number names it again.
- **Undo after the × of a picture** brings the picture and its label back.
- **Descriptions of pictures** can have 4,000 characters instead of 200. You can write one while the picture is still being prepared.
- **A code block can turn its line wrap off**, with the button in its corner.

### Sending

- **Alt+Enter** in an editor tab sends the message and closes the tab. The session goes on.
- **Unsent text on all your computers:** what you typed and did not send is also in the message box of the same session on your other computers. When both have a text, you choose: **Use both**, **Use the other** or **Keep mine**. A click shows the other text first.

### The @ menu

- **Left and Right** go from filter to filter.
- **Projects of other machines** are in the list, with the name of the machine.

### Messages

- **Algorithms in LaTeX** are drawn as a paper prints them, when **Pseudocode** is on in T3 Code's settings. **Show code** shows the source.

### Fixed

- A letter typed over the whole message is no longer lost.
- What you type after the large question or the window for a quote's comment closes stays at the cursor.
- Typing in a message with many pictures is faster.
- A click on the second of two quotes that touch opens the second one.
- A message that comes back to be edited keeps both when it names two files with the same name.

## 0.3.26 — Prerelease

Works best with T3 Code fork 0.1.18-rev.3. Older fork versions and official T3 Code work as they did with 0.3.25; what they lack stays hidden.

Drafts, Send all, a waiting message that stays back while you edit it, the filters of the **@** menu, files of other machines, **Cite** for pictures, **Reply** on your own messages and the question window need **Fork Features** (Settings → Connection), which is off unless you turned it on. Everything else is for everyone.

### Message box

- **The message box is T3 Code's own.** Files, sessions, models, skills, quotes and pictures stand as labels inside the text, and Markdown is formatted while you type. What is stored and sent is the same text as before, so old drafts open.
- **A link shows as its words.** A click opens it, a web address in the browser and a file in the editor. Ctrl+click (Cmd on macOS) puts the cursor into it and shows the Markdown.
- **Cut and delete take pictures along**, and undo brings them back. Three settings say for which pictures.
- **Up arrow** in an empty message box brings back what you sent before, **Down** goes forward again.
- **A long paste becomes a file** from 32 KB on. Ctrl+Shift+V keeps it as text.
- **Large pictures are made smaller** before they are uploaded, and HEIC photos work. **Resize Image Attachments** turns the first off.
- **Cite** also puts a picture of the conversation into your message and asks what it shows. **Describe New Pictures** asks for every picture you add.
- The permission mode always stands beside the model.

### Sending

- **Save a message for later, or send it at a set time**, from the arrow beside Send or as a VS Code command.
- **A waiting message you edit stays back** until you are done.
- **Send all** sends all waiting messages together. The arrow beside it sends only yours or only those of agents. Each row shows who wrote it.

### The @ menu

- **Projects and models** can be named.
- **A row of filters** narrows the list. Typing `@:file` or `@:session` does the same.
- **Files of another connected machine:** choose the machine in that row. The agent gets a copy, with the machine and the path; of a folder, an empty file or one that is too large, only the machine and the path.

### Messages

- **Code has the colors of your VS Code theme.**
- **Copy a table** as Markdown, CSV, HTML, for chat apps or as a picture.
- **A diagram can show its source.**
- **Reply** also stands on your own messages.

### Questions

- **How a question opens** is a setting: one line, card or window. It never opens by itself while you write.
- The question window has only two buttons at its upper right: back to the card, and down to one line. **Dismiss** stands apart from them.
- One yellow line goes round what you are answering, and the question stands clear above it.

### Fixed

- Prompt suggestions start on every connected machine.
- Undo no longer opens the description of a picture again.

Bundled T3 Code fork client packages now come from v0.1.18-rev.3.

## 0.3.25 — Prerelease

Works best with T3 Code fork 0.1.18-rev.2. Older fork versions and official T3 Code work as they did with 0.3.24; what they lack stays hidden.

Most of this needs **Fork Features** (Settings → Connection), which is off unless you turned it on. What is under **Fixed** and the last point under **Questions** are for everyone.

### Questions

- **A question and your answer are one block** inside one yellow line, with the tabs **Answer** and **My message**. Each has its own text and its own undo.
- **+ note** beside an option takes your words on that option, with formatting, pictures and files. Notes go out with the answer, also for options you did not pick.
- **The large question is a window.** Drag its title to move it, an edge or corner to resize it, and the line between text and answers to share the space. A double click on the title or the line brings the standard back. Size and place are kept.
- **Whatever waits for you is yellow** in the session list and the worktrees, also while the agent works on. Blue is left for work and for the open chat.
- Two views of one question that change different parts of its answer keep both.
- **Dismiss** is red, as large as the button beside it, and reaches the edge.
- As in T3 Code, a question no longer shows the messages you sent while it was open. They stay in the chat.

### Stopping

- **A bar on the message box shows what still runs**, such as helpers and commands. Click it for the list, where each helper has its own **Stop**.
- **Stop asks for a second click** within four seconds, as does removing a queued message. When something new has started in between, nothing is stopped and a message says so. **Stop and remove need a second click** in T3 Code's settings turns this off here too.
- **Escape twice** stops the agent and leaves its helpers running, while the cursor is in your message or answer and nothing else is open or waits for you. This needs T3 Code fork 0.1.18-rev.1 or later.
- **Escape** also closes the list of files and commands, a picture or past message shown by hovering, and the scheduled tasks, wherever the focus is.

### Chat

- **Cite** replaces **Quote**: it puts the text at the cursor at once, into your message or the answer you are writing. The pencil on its chip adds a comment. A click on the chip, or on a quote in a sent message, goes back to where it is from, also in your own messages.
- **Add to Chat** is in the menu of the editor and of the Explorer, for a selection, whole files and folders. **Add to chat** on a picture puts it into the message or answer you were in.
- **Pictures you sent** stand in one row, all of one size.
- **List assist** is a picture beside the list buttons, as in T3 Code.

### Lists and usage

- The band of a project is colored over its full width, and a line at the left marks what is inside an open session.
- **Collapse all** closes every project and session in the list, also inside Snoozed, Settled and Archive. A project has the same button for its own sessions.
- A line on each usage bar shows how much would be left at an even pace.

### Fixed

- **Nothing is lost while a message is being sent.** A cited text, a file reference or a side chat that comes meanwhile goes into your next message, or into this one when it could not be sent. The message stays locked when you go to another chat and come back, so it cannot be sent twice, and undo still works when it could not be sent.
- While you write a word with an input method, references and pictures wait until it is finished.
- **Escape** closes the options of a narrow message box wherever the focus is, and what hovering shows.
- Coming back from **Send** or a file choice no longer takes the cursor out of another text field.
- A picture that is still on its way is no longer lost with **/fork**, and a reference that you add to an archived chat is refused with the reason.
- **Edit from here** puts your old message above what you have written since, instead of replacing it.
- A sound file you sent has a player wide enough to use.

Bundled T3 Code fork client packages now come from v0.1.18-rev.2.

## 0.3.24 — Prerelease

Works best with T3 Code fork 0.1.18-rev.0. Older fork versions and official T3 Code work as they did with 0.3.23; what they lack stays hidden.

Named sections, sessions grouped by project, tabs in a question and a question's large page need **Fork Features** (Settings → Connection), which is off unless you turned it on. Everything else is for everyone.

### Pictures in a message

- **Short labels.** The message box shows `[Image 1: close button]` in color instead of a long link. Click the label to change the words, replace the picture or remove it. When you remove it, your words stay as text.
- **Your words stay with the picture.** Words you select become the description also when you drop a picture or use the paperclip, as they did for a paste. A picture pasted over a selected label keeps the words. Text that a label cannot hold, such as several lines, brackets or a file reference, stays where it is, and the picture goes after it. A file that you add no longer replaces the text you selected.
- **Sent pictures** are numbered 1, 2 and so on in the order of the text, in the message and for the agent. They show whole on white, with a light blue number and your words below.
- Sent and queued messages, the message overview and search show your words, never the link behind them. Search also finds the file name. A queued message is edited as labels, too.
- **A copied label is text now.** Copying a label no longer takes its picture into another chat or program. Use **Copy image** in the picture's preview for that. Within the same message, a label that you cut and paste is still the same picture.
- **Rewind** brings your message back without the links behind its pictures: their words stay as text.
- Drafts from 0.3.23 open with labels.

### Questions

- **An option and your own words are one answer.** Picking an option no longer clears what you typed, and typing no longer clears the option. A second click takes the option back. **Alt+1** to **Alt+9** pick an option while you type.
- **A question waits while you write.** Over a draft it comes as a closed yellow row with **Answer** and opens only when you choose it. Closing it brings you back to your message, with the cursor where it was. Several waiting questions each have a row, and a new one never replaces the one you have open.
- An answered question has a filled green mark in its tab.

### Lists and look

- **A session in the list opens only when you open it.** Sessions with named sections, such as "Testing", no longer start open. What you open or close, also the groups inside, stays that way over a restart, when the session moves in the list and after a search, for each window by itself. After this update every session is closed once.
- A closed session with the open chat inside has a light gray row, so you see where you are. A search or a tag filter that finds something inside a session shows it, and changes nothing about what you opened.
- The tabs of the session manager (Projects, Tasks and the others) look like editor tabs on a darker gray row. With Fork Features on, the gray band of a project starts after its arrow.
- The buttons above the message box have a row in the color of the side bar's title. Context usage stands at the left below the text, after the model and the permission mode.
- Buttons in the message box and on questions are plain, as **Send** is. **Dismiss** stays red.

### Fixed

- After **Add to main chat** the cursor could be missing from the message box when VS Code showed the main chat late.
- When a question closed without an answer while you wrote a message, its words joined the message, the cursor jumped to the end and spaces at the end of your text were lost. Now both stay.
- Removing a picture, file or quote above the text could end **Ctrl+Z** for what you had typed before.
- **Find in session** finds every description when one picture has several, calls them "attachment" in its results and highlights them in the message.

## 0.3.23 — Prerelease

Most of this version is behind **Fork Features** (Settings → Connection), which is off unless you turned it on. With it off, lists, question cards, message box and chats stay as they were in 0.3.22, apart from the section "For everyone".

### For everyone, also with Fork Features off

**Fixed**

- Saving a new or changed scheduled task works again. In 0.3.22 every save failed with "Expected JSON value".
- After **Ctrl+K** the cursor stays in the message box. When VS Code showed the chat a moment later, it was gone, and typing did nothing.
- A chat that is on two of your machines no longer mixes them up. When the machine it is open on goes away, the other one's own messages load first, and an answer never goes to the wrong machine.
- A file waiting in a message box is not uploaded by itself to another machine that has the same chat. The message box asks you to attach it again.
- Removing a worktree is never forced any more. It looks for new edits once more right before the folder goes, and stops if there are some.
- The usage box no longer flickers while agents work. It was drawn anew at every state change, also when nothing in it had changed.
- An old tool output that T3 Code has deleted says so, instead of offering to load it again.

**Changed**

- Working, Input, Approval, Done, Failed and Woke use fixed, solid colors and bolder text. They came from the VS Code theme before, whose green is pale on a light sidebar.
- The usage box of the status bar looks like T3 Code's: solid bars, and a list in its heading to choose which provider it and the meter show. **Automatic** follows your settings and the active chat again. It no longer names accounts when a provider has several.
- Bundled T3 Code fork client packages now come from v0.1.18-rev.0.

### With Fork Features on

**Lists**

- **Sessions stand under their project** when no folder or several projects are open, and the tab is then called **Projects**. A project is one row over all your machines, with **+** for a new chat there and, with no folder open, a button that opens its folder. In a window with one project the tab stays **Sessions**, without groups. Rows are as low as in VS Code's own trees.
- **Sessions that wait for you stand on top**, longest wait first, with a blue band; pinned ones follow. A session also counts when a side chat, a subagent or a session in one of its sections asks. Sending with "open the next session" follows the order you see.
- **Pinned sessions move by dragging the row**, with Alt+Up and Alt+Down, or with **Move up** and **Move down** in the menu.
- **Named sections under a session**: sessions that an agent put in a section, such as "Testing", are listed under the session that owns it instead of loose in the list. **Remove from section** in the session's menu takes one out. The `section:` labels no longer show as tags.
- **Workspaces**: a new tab lists T3 Code's workspaces, and **T3 VSCode: Open Workspace…** opens one from anywhere, in this window or a new one. Projects that are not on this computer can be copied to it first. A workspace that is open follows changes made in T3 Code. Its VS Code settings and folders you added yourself stay, on this computer only.
- **Worktrees are a tree** of projects, machines, worktrees and their sessions. The actions are in the right-click menu. Worktrees whose folder is gone fold into one row.
- **Names of accounts** given in T3 Code show in the usage box, the status bar and its list.

**Chats**

- **Question cards** show one question at a time. **Dismiss** is red and asks first. Answers take pasted and dropped pictures and files, and text you cite. **Open large** shows a question as a page over the chat, or in an editor tab from the side bar. What you wrote stays with the question over a reload, a move to another place and a dismissal; files stay until the window closes or reloads, and are uploaded only when you submit. If you change the same answer in two places, the second one says so and keeps what you typed. If it closes unsent, a line under it offers to copy or delete your text; on T3 Code servers that can, **Answer after all** brings the question back with all of it.
- **Message columns**: read a chat in two or more columns in a wide tab, with your own line width. One column stays the default; the choice is per tab, and **Use for all chats** makes it the default.
- **Machine, checkout and branch** stand in a row below the message box.
- **Larger pictures**: rest the pointer on a picture or diagram to see it larger. Pages have an **Open large** button.
- **VS Code's Cut, Copy and Paste menu** opens only in text fields and on selected text, and **Select All** in a chat takes the conversation, not the whole view.

**Actions of a chat**, in its menu and in **Thread Actions**, where the machine's T3 Code can do them

- **Turn into a session**: a side chat becomes an ordinary session. Its open tab and its draft stay.
- **Continue on another machine…** now also for chats in a project, not only No project chats. If the other machine cannot tell which project the chat belongs to, you choose it.
- **Move to a new worktree…** and **Move back to the project folder** for a chat that has already started. You are told first when uncommitted edits stay behind.

## 0.3.22 — Prerelease

Works with T3 Code fork 0.1.17-rev.4 and later as T3 Code itself does there. With an older or an official T3 Code, or with **Fork Features** off, the Machines button and lists stay as they were.

**New**

- **Start T3 Code**: when T3 Code is installed but not running, a button starts its background service or the desktop app, and VS Code connects by itself. Pairing still needs the `t3` command.
- **Question cards show what the agent added to decide by**: text, pictures and pages, for the card and for each question, and its replies to what you asked meanwhile. Looking at them never sends your answer.
- Messages that an idle session keeps for later say **Waiting until** and the time.
- **Tasks paused by settling**: settling a session pauses its repeating tasks. The task list and editor say so, and settling offers **Keep running**.
- A scheduled task that runs a script first now shows it in the task editor, read only, and says so when a change of session or workspace moves the script along. Edit the script in T3 Code.

**Changed**

- With **Fork Features** on, machines are added and removed in T3 Code, under **Settings → Machines**, and VS Code follows. Machines that were added automatically are signed in to again once, by themselves. T3 Code lists VS Code once and can sign it out everywhere.
- With **Fork Features** on, stars, hidden models and model order change on all your machines at once. A machine that has its own list keeps it, and one that missed a change no longer takes it away from the others. In a chat on somebody else's machine, your own machines with lists of their own stay as they are.
- The local sign-in renews itself while you use it, instead of ending after 30 days (T3 Code 0.1.11 or later).
- Setup and link texts no longer name settings pages that moved in T3 Code.
- Saving a scheduled task leaves the script T3 Code runs before it as it is.
- Bundled T3 Code fork client packages now come from v0.1.17-rev.5.

**Gone from VS Code** once T3 Code manages the machines (fork 0.1.17-rev.4 or later, **Fork Features** on)

- The **Machines** button with its health icon, and with it **Rename**, **Ignore** and **Machine details**. Use T3 Code's **Machines** page.
- **Enable agent access**, **Renew agent access** and **Remove agent access**. In T3 Code, under **Settings → Machines → My machines**, confirming that machines are yours links them for agents both ways, with full access and no end date. **Agents on other machines can work here** on a machine's page turns their agents away. For less access or an end date, run `t3 environment link`; `t3 environment unlink` ends one link.
- **Add Environment from Pairing Link**. **Manage Environments** stays in the Command Palette, to disable, reconnect, remove or sign in again.
- Cloning this project onto a machine stays: in a new chat, open the machine name above the message box and choose **Add to another machine**.

## 0.3.21 — Prerelease

- **Continue a No project chat on another machine** (T3 Code 0.1.17): the chat menu and **Thread Actions** offer it for a No project chat when its server runs T3 Code 0.1.17 or later and has a linked machine. The conversation and its folder move; the copy here becomes read-only.
- New No project chats start with their first message, as in T3 Code, which gives each its own folder under No project, so they can move. Chats started earlier keep working but stay in the shared folder.
- **`/fork`** starts a new chat from the last completed reply.
- **Copy link** now sits in the thread menu itself; the rest moved to **Copy other**.
- **Ctrl+Shift+,** and **Ctrl+Shift+.** lower and raise the reasoning effort while a T3 chat has focus, in editor tabs and the Secondary Side Bar (Control on macOS too).
- **Pasted API keys**: on servers that support it, recognized keys pasted into the message box become chips instead of text. **Secure key** / **Secure all** stores them in private files on the server and adds a reference to the message; one key pasted while the agent asks for a secret fills that request. Ctrl/Cmd+Shift+V pastes as is. Undo still removes each paste or reference in one step.
- **Broadcast mode (beta)**: **T3 VSCode: Toggle Broadcast Mode (Beta)** masks detected emails, IP addresses, API keys and amounts while you share your screen, in the chat views and in what VS Code draws for the extension (tab titles, status bar meters, pickers, notifications and tooltips). Copied and sent text is unchanged.
- Long conversations stay responsive while several tabs show them, and chats stay visible while the connection recovers; a cleanly closed server connection now reconnects.
- Usage hovers show remaining quota and let you pick the provider to track on this machine. Repository labels drop the owner unless two owners share a name.
- The T3 VSCode output channel logs connections, retries, closures, pairing failures and slow snapshots for this machine and paired machines, with short machine identifiers instead of addresses. If all retries fail, setup shows the last problem.
- Windows: generating license notices no longer fails to start pnpm.
- Bundled T3 Code fork client packages now come from v0.1.17-rev.0.

## 0.3.20 — Prerelease

- Open several chats in the secondary sidebar. Drag tabs or press Shift with the arrow keys to reorder them.
- Move a chat between the editor and sidebar from the tab or chat header. Drafts, attachments and reading position travel with it. The undo history starts fresh when the composer reopens.
- Expand Snoozed, Settled and Archive together without overlapping rows.
- Restore conversation tabs after reloading VS Code, including chats on machines that reconnect later.
- Choose the secondary sidebar for conversations with `t3-vscode.chatLocation`. Drafts and undo history survive references inserted as the sidebar opens.
- Connect to paired HTTPS servers and open Windows file links at the requested line and column. Installer links reveal the package in Explorer.
- Bundled T3 Code fork client packages now come from v0.1.16-rev.6.

## 0.3.19 — Prerelease

- Sessions show a bot and the number of running subagents when any are active.
- Open **Machines** in a native picker with live status and keyboard navigation. Select a machine to manage pairing, access and projects. Disabled machines show a grey dot.
- Pooled status bar hovers show one segment per account, with expired reports marked as waiting.
- Reduce startup work by loading Machines on demand and deferring peer health checks. Reuse usage hover content while it is current. A failed health check is retried on the next focus.
- Bundled T3 Code fork client packages now come from v0.1.16-rev.3.

## 0.3.18 — Prerelease

- Open **Machines** from the view toolbar. Its status dot shows connection health, and the square dialog holds pairing, agent links, and machine actions.
- Hover over a usage meter for a Copilot-style breakdown with the plan, percentages used, quota bars, reset times, and management links.
- Machine help is shorter. Labs instructions appear only for older servers that require them.
- Bundled T3 Code fork client packages now come from v0.1.16-rev.2. The T3 Code desktop app and localhost web app can automatically link paired machines for agent access.
- Fresh-context regression review approved the prerelease for packaging. The full browser UI suite passed, including image-paste undo and redo.

## 0.3.17 — Prerelease

- Synced the bundled T3 Code client packages from the fork release 0.1.15-rev.0 (T3 Code 0.1.15). The source pin is recorded in `vendor/VERSION.json`; the minimum supported server is unchanged.
- Rename a machine: a connected machine running T3 Code 0.1.15 or later, including this computer, has a **Rename** (pencil) button in the Machines list. The name is saved on that machine, so every device that connects to it shows it; leaving it empty gives the machine its computer name. The list also follows names changed elsewhere, and keeps them while a machine is offline. Older servers show no Rename button.
- Less data over the connection to T3 Code 0.1.15 servers, as T3 Code's own client asks for: streamed replies arrive as appended text, settled thoughts, subagent results and checkpoint file lists arrive trimmed (their full text loads when you expand them), settings leave out default values, and the session list leaves out default fields. Older servers keep sending everything, as before. The extension also stopped opening a second copy of the server settings stream.
- A thread menu's submenus (Snooze, Tags, Auto-settle, Copy) open beside the menu instead of on top of it in a narrow sidebar. The menu shifts a little when needed, and a submenu too wide for either side wraps its text.
- In **Full access**, a file chosen with the paperclip that is over T3's upload limit is inserted as a link to its local path instead of failing, as T3 Code does. This applies only to conversations on this computer's server and not where a managed policy denies Full access; one undo removes the inserted links.
- **Send now** keyboard shortcut, as in T3 Code: Ctrl+Enter sends the first queued message now when the message box is empty or focus is elsewhere (on macOS, always), and Ctrl/Cmd+Shift+Enter does so while typing, unless your send shortcut needs Ctrl/Cmd: then that chord steers your message (in an idle session, sends it and opens the next one) and sends the queued message only when the message box is empty. The first queued message shows **Ctrl ↵** key caps.
- Ctrl/Cmd+Enter in an idle session sends and then opens the next session from the tab's History list, as T3 Code's send-and-next does; after the last session it opens a new chat tab. When your send shortcut is Ctrl/Cmd+Enter, add Shift. While an agent works it still steers.
- Number keys 1–9 pick an option of a waiting question while focus is outside a text field, as in T3 Code; the numbers show beside the options. Picking only selects; **Submit answers** still sends. Digits typed in the message box or an answer field stay text.
- New **Composer → Send Shortcut** setting (`t3-vscode.sendShortcut`, [issue #1](https://github.com/busFred/t3-vscode/issues/1)), matching T3 Code's send shortcut: `enter` (default, unchanged), `mod-enter-multiline` (Enter sends a one-line message; once it has several lines, Enter adds a line and Ctrl/Cmd+Enter sends) or `mod-enter` (Enter adds a line, Ctrl/Cmd+Enter sends). It covers every chat tab and typed answers to questions, and applies immediately. While an agent works, the send key queues; when it is Ctrl/Cmd+Enter, add Shift to steer. The hint beside Send shows the keys for the message you are writing. Enter that adds a line continues Markdown lists.

## 0.3.16 — Prerelease

- Synced the bundled T3 Code client packages from the fork release. The source pin is recorded in `vendor/VERSION.json`; the minimum supported official server is unchanged.
- Optional fork features are off by default under **Connection → Fork Features: Enabled**. On a supported fork server, shared model preferences keep favorites, visibility and model order in server settings and apply changes across compatible connected machines. Switching the feature off restores the extension's own saved preferences.
- With fork features enabled, the Machines list can automatically pair full-access linked machines from the local server. Automatically paired machines are labeled and follow the link's lifecycle; manual pairings and remembered removals are respected. Automatic additions can be paused separately.
- Shared-machine polling runs only in the focused window, reads stored link names without probing machines, and skips unchanged catalog work. Cross-window catalog locks protect pairing and edits, recover expired or damaged owners, and allow renewed tokens to be saved if the lock is unavailable. Failed self-revocation is reported in the T3 VSCode output channel.
- A split assistant response shows one action footer and timestamp per run. Streaming updates reuse unique transcript rows and unchanged model preferences.
- Editing a scheduled task to post results to a new session clears its previous result-session binding while preserving its origin.

## 0.3.15 — Release

- Synced the bundled T3 Code packages with the latest upstream release (v0.1.11). The server floor is unchanged (0.1.5).
- Side chats (T3 Code 0.1.11): ask a side question without derailing the conversation. Start one with `/side` or `/btw` (the text after it becomes the question) or **Start side chat** in the thread menu. It opens in its own tab beside the main chat, with the main chat's history folded into one row. **Add to main chat**, or `@` in the main chat, attaches it to your next message. Side chats are listed under their conversation in Sessions, before Subagents, and a parent shows when one needs your input. They need a machine whose T3 Code server supports side chats (0.1.11 or later); elsewhere **Start side chat** is shown disabled, and `/side` or `/btw` as a message now says the server needs updating instead of sending the text, as T3 Code does.
- Paired machines running T3 Code 0.1.11 or later renew this computer's sign-in while you use them, instead of needing a new pairing link every 30 days. The session is bound to a key kept in VS Code's secret storage. A machine that signs this computer out, or one left unused for 30 days, shows **Pair again**. Older machines and the local server work as before.
- The thread menu (⌄ in a chat's header) now opens under its button instead of far to the left.
- The **Replying to** chip keeps its icon and text on one line.
- Fixes from T3 Code 0.1.11:
  - Spaces typed at the start of a line show in sent messages.
  - `~/` file links open from your home folder.
  - Jumping to a citation moves keyboard focus to it.
  - Reconnecting to a paired machine keeps retrying even if a status update fails.
  - A model a server lists twice appears once.
  - Message-rail previews show quoted text instead of raw markup.
  - A failed run shows Failed instead of Waiting.
  - Copying items from the middle of a numbered list keeps their numbers.
- Validation (final source `377f746`): typecheck clean; 888/888 unit tests; `pnpm run build`; `verify-views.ts` 16/16; `verify-ui.mjs` 6 PASS lines; real VS Code `verify-edh.mjs --undo-only` 18/18 on the exact source against an isolated T3 Code 0.1.11 server, including both side-chat insertions in a new chat panel and a session tab, no waiver; live `verify-host.ts` 4/4 and `verify-edh.mjs --requests-only` 2/2 with GPT-6 Luna Low; key-bound pairing and renewal checked live against isolated T3 Code 0.1.11 servers. Reviews: fresh-context regression review APPROVE WITH NITS; Fable security and performance audit "ship after fixes" (fixed); five-round council (final scores Claude Opus 9.5, Gemini Neon 9.5, Muse Wonder Full 9.5, Codex Sol 7, whose remaining point is unchanged from 0.3.14 and was declined); final fresh-context regression review APPROVE WITH NITS (fixed).

## 0.3.14 — Release

- Synced the bundled T3 Code packages with the latest upstream release (v0.1.10). The server floor is unchanged (0.1.5).
- Reply to an assistant response: a Reply button beside Copy puts a "Replying to" chip in the message box, and the message tells the agent which earlier response it answers. Sent replies show "Replying to …" from any client. Offered only when the conversation's machine runs T3 Code 0.1.10 or later, because older servers silently drop the reply link.
- Stop shows "Stopping…" and ignores repeat clicks until the run stops (or 10 seconds pass).
- While a run only waits on subagents it started, it says "Waiting on a subagent" instead of "Working", on screen and for screen readers.
- Text typed into a question card is no longer lost when Stop or a timeout closes the question: it moves to the message box.
- A stopped run no longer shows the green Done badge in Sessions; a one-hour snooze reads "wakes in 1h" instead of "60m".
- A long jump from the message rail no longer stops short of the chosen message (an existing rare issue, about 1 in 100 long jumps).
- Slash commands follow T3 Code 0.1.10: typing `/model something` no longer keeps the menu open, and Windows-style paths stay out of the menu.
- Validation (final source): typecheck clean; 826/826 unit tests; `pnpm run build`; `verify-views.ts` 16/16; `verify-ui.mjs` 5/5; real VS Code `verify-edh.mjs --undo-only` 14/14 on the exact source against an isolated T3 Code 0.1.10 server, including Reply in a new chat panel and a session tab, no waiver; real VS Code `verify-edh.mjs --requests-only` 2/2 with a live GPT-6 Luna Low question, including Stop carrying a typed answer with one-step undo; live `verify-host.ts` against isolated 0.1.10 and 0.1.9 servers; message-rail jump stress loop 0/360 under 2x CPU throttling; host benchmark (300 conversations, 4,000 items, three views) unchanged vs 0.3.13 (median ~48.5 vs ~50 ms per update, same snapshot size) (2/360 before the fix on 0.3.13 code). Reviews: fresh-context regression review APPROVE WITH NITS; Fable performance/security review OK to ship (fixes applied); re-reviews of the fixes BLOCK (fixed) then APPROVE WITH NITS; rail-jump fix reviewed twice, APPROVE WITH NITS, all should-fix items applied.

## 0.3.13 — Release

- Quoting or copying a selection that spans a table no longer shows long blank gaps: the comment popup's quote preview and the selection menu's "Copy as text" collapse each run of blank lines to one, as quote cards already did. "Copy as Markdown" and the saved quote are unchanged.
- Validation: typecheck clean; 793/793 unit tests; real VS Code `verify-edh.mjs --undo-only` 12/12 on two consecutive runs on the exact source, no waiver. The gate now retries its sidebar setup click (up to 3 times, each logged) because VS Code on an isolated display sometimes drops the first click after revealing an editor; this also failed on unchanged 0.3.12 code, and the undo, redo and composer-return checks are unchanged. Fresh-context Sonnet reviews of the fix and of the gate change: both APPROVE WITH NITS.

## 0.3.12 — Release

- Synced the bundled T3 Code packages with the latest upstream release (v0.1.9). The server floor is unchanged.
- A finished round folds its working steps (thoughts, tool calls, running commentary and images read on the way) behind one "Worked for …" row, as in T3 Code. Replies to a steer and the final answer stay visible; opening a fold shows the usual work groups, still collapsed, and a search hit or quoted source inside a fold opens it.
- Images the agent reads or returns mid-run show as small chips that open the image, instead of full-width previews.
- Right-click an image for Copy image, Save image as…, Open in editor and, for a workspace file, Copy path.
- Reasoning effort is a column in the model picker, with Speed and Ultracode in its footer; the picker is wider (560px) and the model button shows `Model · Effort`.
- The message box can be resized by dragging its top edge; the height is kept per tab, and double-click resets it.
- When a provider does not report its permission levels, the menu now offers all four, including Auto-accept edits.
- Account & Usage: the Pooled dropdown is the same size as the account dropdown.
- Faster with many conversations: unchanged sessions and transcript order are no longer resent on every update (885 KB → 22 KB per streaming update on a 300-conversation test), and the sidebar no longer builds a transcript.
- Send while attachments are still uploading; the message waits for them (up to 30 seconds) and keeps undo intact.
- The server's suggested next prompt appears above an empty composer.
- The transcript shows where the model or reasoning effort changed.
- A Waiting conversation shows which background work is holding it.
- Approve or decline a child conversation's approval from its parent, after an explicit "Show request" step.
- Allow an MCP app for the whole session, not only once.
- Screen readers announce what the agent is doing (running a command, editing files, thinking) and when it needs your input.
- A pull-request link opens at the comment, diff line or checks tab it points to.
- Images returned by MCP and OpenCode tools are shown.
- The context meter uses T3 Code's own context-window calculation.
- Security hardening from a fresh audit: stored credentials bind to the exact server origin, an approval answered from a parent conversation must belong to one of its child conversations and can only accept or decline, and process checks reject invalid ids.
- Fix "Copy link" in the session menu, which never copied.
- Keep the message box's undo history while a draft is loading: it is now held read-only instead of disabled, which had cleared the history (for example when a background draft reload failed).
- Validation: typecheck clean; 793/793 unit tests; `verify-ui.mjs`, `verify-views.ts` and `verify-worktrees.mjs` pass end to end; real VS Code `verify-edh.mjs --undo-only` 12/12 on the exact source in both a freshly seeded and a long-used isolated home, no waiver. Fresh-context Opus regression reviews: one blocking finding (a value reply blanked the view after Save image or Copy link) and eight smaller ones, all fixed and re-reviewed; a further review cleared the test-script fixes; a final review cleared the read-only restore fix. Known minor issues: clicking the message box while a draft is still loading can drop its saved caret position (the text is kept); choosing Ultrathink while a draft is still loading can replace that draft (also in 0.3.11).

## 0.3.11 — Release

- Fix finished tasks delegated to another machine appearing as top-level sessions once their (long) parent conversation was opened; they stay under the parent's Subagents.

## 0.3.10 — Release

- Worktrees groups by machine name and loads paired machines’ checkouts from their own servers. Multi-root machines retain repository headings; **Machines** controls visibility.
- Tasks replaces the project selector with machine shelves, saved fold state and machine-targeted new-task actions. Remote task groups explicitly report that tasks are unavailable and expose no local actions.
- Repeated project names in project pickers use machine names.
- Packaging now requires a passing real VS Code native-undo run on the exact source (see AGENTS.md).
- Fix Ctrl+Z after pasting an image (real clipboard paste in VS Code) or quoting a conversation: the insertion is one undo step again, and redo restores it. Sending waits while a paste is still placing its reference.
- Machines show whether this window's project is on each machine and can add it (clone) from the sidebar.
- Project pickers name the machine for same-named projects and match the other inputs' height.
- Reconnect and Settings moved to the sidebar title bar beside Open Web UI; the sidebar has no footer.
- More solid colors for status icons, labels, chips and badges.
- Machines show their status as a solid light on the machine icon instead of "Connected" text.
- Machine rows keep their actions always visible on the name line, show missing capabilities as red tags to click, and hide the address. Project actions disappear when the repository is available; connected remote machines missing it show a green triangle with a white exclamation mark and an explanatory tooltip. This never affects the collapsed title indicator.
- Cosmetic update validation: `pnpm typecheck`, `pnpm build`, the three focused peer/environment test files, `node --check scripts/verify-ui.mjs` and `git diff --check` pass. Fresh-context Codex regression review against `7d9383f` approved; no composer, bridge or native-undo guard changes. Interactive UI/native suites were not run at the owner’s request. Native-undo packaging waiver (`T3_VSCODE_NATIVE_UNDO_WAIVER`): "Owner requested skipping interactive tests for cosmetic machine badge/button visibility changes; composer, bridge and undo behavior are unchanged."
- Previous iteration validation (before the cosmetic project-badge update): typecheck clean; 740/740 unit tests; `pnpm run build`; `scripts/verify-ui.mjs` with machine-group, remote-checkout, task-shelf, project, title-bar, failed-clone and paste-undo checks; real VS Code `verify-edh.mjs --undo-only` 11/11 on the then-current source, using invisible Xvfb for both VS Code and clipboard helpers. Earlier fresh-context Opus reviews and the final fresh-context Codex regression review approved after fixes; the latter corrected clipboard display isolation, automatic Xephyr windows, failed-clone spinners, full-name tooltips and tag contrast, then confirmed the matching native-undo stamp. `verify-views.ts` passes the composer undo/clipboard guards, then still stops at "Steer with queued message", which also fails at v0.3.7. Paired machines' tasks are not yet available. Not exercised on macOS/Windows.

## 0.3.9 — Release

- Machines: one remove menu per machine that asks whether to remove the conversations from VS Code or the agent access, describing each; an ⓘ replaces the standing description; chips read "Agents (Auto)"; roomier rows.
- Account & Usage: only Per account folds usage windows; Pooled no longer folds.
- Validation: typecheck clean; 728/728 unit tests; `pnpm run build`; `scripts/verify-ui.mjs` passes, with new remove-menu, chip, info-icon, focus-return and Pooled no-fold checks. Fresh-context Opus regression review: APPROVE WITH NITS, and all five nits are fixed (menu anchoring and focus on reconnecting rows, in-flight unlink, wording, info-icon name). Not exercised in a live VS Code window. The published VSIX checksum is recorded in docs/publishing.md.

## 0.3.8 — Local build (not published; its changes ship in 0.3.9)

- Replace separate machine lists with one Machines list, showing Conversations and agent access independently.
- Add either or both capabilities in one address-first flow; enable agent access for an existing conversation machine using a host-only minted code, with manual code fallback.
- Preserve connection actions, policy explanations and confirmed removal of agent access.
- Keep the Account & Usage, Machines and Sessions titles in view however long their lists are; drag or use the keyboard to adjust the Machines list height.
- Fold usage windows (Session, Week, Fable, Month…) when a provider reports more than one; tighter usage and machine rows.
- Faster sidebar and transcript updates with many sessions and while replies stream; hidden views no longer receive updates until shown.
- Validation: typecheck clean; 727/727 unit tests; `pnpm run build`; `scripts/verify-ui.mjs` passes, with new Machines, pinned-section, resize, compact and folding fixtures. Each feature had a fresh-context Opus regression review: performance and Machines APPROVE after fixes; pinned sections BLOCK → fixed → APPROVE WITH NITS (nit fixed); foldable usage APPROVE WITH NITS (all fixed). Not exercised in a live VS Code window; live minting against a second machine not run. Local installer only.

## 0.3.7 — Release

- Tag conversations, filter by several tags at once from the tag button beside Sort, hide tagged threads, and reorder pinned conversations.
- Snoozed, Settled and Archive headers stay in view; long shelves scroll on their own.
- Send a selected queued message now when the workflow permits.
- Stop eligible running subagents from Sessions or their transcript cards.
- View linked pull requests, checks and review guides, with supported sign-in.
- Manage T3 linked environments and choose known machines in link requests.
- See managed policy restrictions and the managing organization; webhook task controls now follow the VS Code theme.
- Require T3 Code 0.1.5 or newer and update compatibility with the 0.1.6 server contracts.
- Create guest links and review guest messages before sending or dismissing them.
- Use interactive MCP Apps in the transcript, with approval for tool writes, messages and downloads.
- Review, accept or decline requests to link another environment.
- Schedule one-time and webhook tasks, manage webhook endpoints and inspect deliveries; policy blocks are shown in the editor.
- Search message text progressively with the new Find option.
- See remote delegated subagents beneath their parent, including unpaired tasks.
- Use Force stop when a supported run does not respond to Stop; snooze and wake follow current T3 attention rules.
- See approval reasons, supported decline feedback, question previews and defaults, and secret delivery notes.
- Keep usage accounts and status meter pins distinct by workspace.
- Refresh stale workspace skills and recognize effort options advertised with the reasoning role.

- A **Speed** control next to Effort for models that offer a service tier (such as Codex Fast and Ultrafast) or fast mode. Tiers above Standard are marked because they cost more per request.
- The scheduled task editor has the same Speed select. New setting `t3-vscode.scheduledTasks.defaultSpeed` (default `standard`) keeps new tasks from silently running on a fast tier; set it to `inherit` to follow the server or Codex config.

## 0.3.6 — Release

- In **Pooled** usage meters, an account whose 7-day limit is used up no longer counts its 5-hour and model-week (such as Fable) limits towards the pooled figure. Its 7-day limit still counts; **Per account** is unchanged. A model week such as Fable resets with the earliest locked-out account.
- Several accounts show as `Claude · (3)` instead of `Claude · 3 accounts`.
- Reconnecting, expiring and expired machines keep Disable and Remove, and an ignored machine can be un-ignored. Pair again, Enable, Ignore and Unignore are now icon buttons (hover for their names). A Disabled machine always shows its Remove icon.
- A forked session no longer offers the **Run on** machine chooser, since T3 Code cannot move a fork to another machine; it shows where it runs instead.

## 0.3.5 — Release

- Stable release of everything in the 0.3.4 prerelease below: conversations on other machines (the **Run on** chip and **Add to another machine**), the T3-style thread menu with Snooze, Duplicate, Mark unread, Auto-settle and Copy, unread dots, the Snoozed shelf, and the rail and project chip changes.
- **Auto-settle ›** is hidden for sessions on a machine whose T3 settings never auto-settle (off globally and in every project), instead of always showing "Enabled". It follows each machine's own settings and updates when they change.
- **Account & Usage** has a more compact header: Pooled/Per account sits beside the provider picker, the hub or machine beside Refresh and Status meters, and the plan on the same row as the update time. Usage bar tracks are easier to see on light themes.
- Thread menu submenus (Snooze, Auto-settle, Copy) always open beside the menu instead of folding inline in narrow sidebars.

## 0.3.4 — Prerelease

- **Start a conversation on another machine.** A new chat shows a **Run on** chip above the message box when a paired machine has this repository. Choosing one runs the chat there: its models, effort and modes, its checkouts (root, an existing worktree or a new one), and its files and slash commands. The first message launches the conversation on that machine in one step. A started conversation shows "Runs on ‹machine› · ⑂ branch" in the same place.
- **Add to another machine.** The Run on menu can clone this repository onto a paired machine that lacks it: choose the destination folder, SSH or HTTPS, and which ignored files (such as `.env`) to copy. The chat waits while it clones and copies, then runs there. A failed clone offers Retry and Remove.
- Drafts for another machine stay on this computer, attachments included. If that machine drops, sending waits until it reconnects, and switching machine uploads attachments again from their kept copies.
- File (@) and slash suggestions in conversations on other machines now come from that machine instead of this computer's server.
- The thread menu now follows T3 Code's order and adds **Snooze ›** (presets or a custom time; a snoozed thread offers Wake), **Duplicate thread**, **Mark unread**, **Auto-settle ›** and **Copy ›** (Path, Branch, Thread ID). Submenus work with the keyboard and fold inline in narrow sidebars.
- **Unread.** A coloured dot and a word mark sessions that need you: Done or Failed when a run finished since you last looked, Input while the agent waits for you, and Woke when a snoozed session comes back. Read state is shared with T3 Code and clears only while the session's tab is visible in a focused window.
- A **Snoozed** shelf above Settled holds snoozed sessions with a countdown until they wake.
- The message box shows the project chip only when there is a choice to make (several folders open, or none).
- The message navigation rail is centred in the whole conversation, and older messages load on their own when you scroll to the top.
- Account & Usage shows the plan and the account hub (such as a machine name) on separate lines, and the Account & Usage and Environments headers line up with native view headers.

## 0.3.3 — Release

- First stable release since 0.2.7. It also brings the 0.3.0–0.3.2 prerelease changes below to the release channel: remote environments, the Environments section, provider subagent status, the long-history connection fix, image preview zoom and Copy image, and composer image copy.
- Upgrading from 0.2.7: status bar meters now default to one **pooled** meter per provider, and their status bar position and hidden state start fresh. To keep a meter per account, choose **Per account** in **T3 VSCode: Configure Status Meters**.
- **Account & Usage** now lists providers rather than accounts. Every Claude (or Codex) account a T3 usage hub such as CLI Proxy reports joins its provider: **Pooled** shows each window's average remaining with the soonest reset, and **Per account** shows one equal-length bar per account, with the email on hover. No setup is needed in T3 VSCode.
- Several instances of one provider (for example Codex Personal and Work) now share one Account & Usage entry and, when pooled, one status meter; choose **Per account** to see them separately.
- A harness signed in with an API key now reads “unavailable” instead of showing errors such as `Codex could not read usage (JSON-RPC -32600)`.
- **Status meters** can show one pooled meter per provider or one per chosen account, pin providers, and choose which windows (Session, Week, model weeks, Month) appear.
- Session actions add **Regenerate title**, which asks T3 for a fresh title, as after the first message. A sparkle marks the session until it lands, and the item turns into **Stop regenerating title** meanwhile.
- **Date Format** adds 05/04/2017, 05.04.2017, Apr 5, 2017 and 5 Apr 2017. The Restore files preview now follows your date and time settings too.
- The message navigation rail's hover preview shows when the prompt was sent (Today, Yesterday, N days ago, then the full date), and the rail is now centred vertically.

## 0.3.2 — Prerelease

- Fix: repeatedly choosing **Load earlier messages** on a long conversation no longer ends in "Reconnecting…" and loses the loaded messages. Long conversations update far faster and send only changed messages to each view; history you already loaded is kept if the connection does drop.
- The image preview has zoom in/out, fit, `+`/`-`/`0`, Ctrl/Cmd+scroll zoom and drag to pan, plus **Copy image** (or Ctrl/Cmd+C) to paste the picture into Word, PowerPoint, Paint and similar apps.
- Fix: copying composer text that includes attached images keeps the images. Pasting into another session tab attaches them again; Word gets text with the images; the T3 web UI or Paint gets a lone copied image as a picture. Other files paste as their names.

## 0.3.1 — Prerelease

- The sidebar "…" menu now offers **Add Environment from Pairing Link** and **Manage Environments** under **Pair with T3 Server**.
- New foldable **Environments** section below Account & Usage lists this computer and your paired machines with their state (Connected, Connecting…, Reconnecting…, Expires in N days, Expired, Disabled). Hover a machine to reconnect, disable or remove it; other actions are Enable, Pair again, Ignore and Add machine….
- Folded, the section title shows one dot: green when everything is fine, yellow when a machine is reconnecting or its pairing expires within 3 days, red when a pairing has expired. **Ignore** silences a machine's current problem until it reconnects or is paired again; ignores are shared by every profile.
- T3 pairings last a fixed 30 days and are not extended by use, so pair each remote machine again with a new link about monthly. The yellow warning appears for the last 3 days.
- If a machine rejects this computer before its pairing expires, it is treated as revoked: it is removed from the list in every profile and a notification offers **Pair again**.
- The "‹machine› disconnected — reconnecting" line above Sessions is gone; the Environments section shows that state instead.
- Provider-run subagents (for example Claude's Task tool) now show **Working** with elapsed time in Sessions while they run, like their parent. Their status comes from the parent session, which is loaded while it is expanded.
- An expanded session lists running subagents under **Running** and folds finished ones under **Past** when it has both; otherwise the list is unchanged.
- Finished subagents that failed show a **Failed** marker; cancelled or interrupted ones show **Stopped**.

## 0.3.0 — Prerelease

- Work with sessions on your other machines. Run **T3 VSCode: Add Environment from Pairing Link** and paste a link from **Create link** in T3 Code on that machine. Its sessions for the same repository (matched by Git remote) appear in Sessions, labelled with the machine name, and you can read, reply, queue, steer, approve, rename, archive and fork them.
- Pair each machine once: paired machines are shared by every VS Code profile on this computer. **T3 VSCode: Manage Environments** enables, disables, reconnects or removes them.
- Sessions on another machine stay listed while it reconnects. Commands sent to it meanwhile report it as disconnected.
- Not yet available for remote sessions: starting new sessions, checkout and branch actions, saved-turn diffs and **Restore files to this point**. **Edit from here** still works. Local sessions are unchanged.

## 0.2.7 — Release

- The effort selector (composer and scheduled task editor) now marks the model's default level with "(Default)", as T3 Code's own picker does.

## 0.2.6 — Release

- Fix worktree sessions that could not continue after their checkout switched branch (for example after an agent ran `git switch -c`). Sending and Retry setup failed with "Cannot change an existing conversation’s checkout."
- Sessions stay bound to their checkout folder. By default they follow the checkout's current branch, as T3 Web does. Choose **Keep the session branch** to hold messages until the branches match. **Session checkout** then offers **Use ‹branch›** or **Switch checkout to ‹branch›…**.
- Set the default in Worktree settings → Session branches and override it per session in Session checkout. These preferences are extension-only.

## 0.2.5 — Release

- Fix conversations failing to load when an agent asks for a secret with T3's `request_secret` tool (T3 Code 0.1.1 and later).
- Answer secret requests privately: a docked "Agent needs your input" card with a masked field, Save and Decline. The secret is sent straight to T3 and never logged, drafted, persisted or shown in the transcript; the transcript keeps a one-line status (saved, declined, ended or waiting).
- Transcript items from a newer T3 that this version does not know now appear as "Unsupported item (type …)" instead of stopping the whole conversation from loading.

## 0.2.4 — Release

- Fix Ctrl/Cmd+Z and redo doing nothing in sessions opened from the Sessions list (custom-editor tabs); native undo now works in every chat tab (verified on Linux; untested on macOS).
- Files picked through the attach dialog stay in the composer's undo history, still land if you switch threads mid-dialog, and Send waits until they are placed.
- Sessions show a muted "Waiting" with elapsed time while subagents, monitors or background tasks (not plain background commands) are still running after the thread's own run ends; archived and settled threads keep their label.
- User-message footer: timestamp, pencil (edit from here), return arrow (restore files) and copy as icon buttons with tooltips.

## 0.2.3 — Release

- Order account usage windows by Session, Week, model-specific weeks (such as Weekly Fable), then Month. Codex shows only its reported Week; unavailable accounts keep ordered placeholders.
- Use the same order in status bar meters and tooltips.
- Promote the extension to the stable release channel.

## 0.2.2 — Prerelease

- Copy as Markdown no longer backslash-escapes ordinary punctuation or inflates blank lines; Ctrl/Cmd+C copies the transcript selection in editor-tab chats.
- Context window meter: a ring and percent left of "List assist" show the active thread's live provider usage with warning/error bands and a token tooltip.
- Sessions list shows "Waiting on subagents" with a running timer while a delegated child thread is still working after the parent's own run settled.
- "Agent needs your input" card follows the prompt font size, grows its custom answer box vertically (Enter submits, Shift+Enter newline) and collapses to one line per request.
- Choosing Claude's Ultrathink effort no longer discards the composer's undo history.
- Changed-files box shows the checkout's branch and a "Merged from subagent" group (source → destination) for files applied from a subagent worktree.
- "Edit from here" rewinds the conversation only; "Restore files to this point" previews agent/your/untracked changes with per-file "Keep mine", dry-run conflict verdicts, and never invokes the server's unguarded file restore.
- Documentation audit: stale investigation notes archived, README/SUPPORT/CHANGELOG corrected, documentation map added.
- Fresh-context regression review found two blocking issues (glob-named kept files deleted by `git clean -e`; sibling `<div>`s joined in Copy as Markdown); both fixed with tests before packaging. A second fresh-context review covered those fixes.

## 0.2.1 — Prerelease

- Version-only republish of 0.2.0's worktree work; no runtime changes. Fresh-context regression review approved the version-only candidate with no findings before packaging.
- Published to the Marketplace prerelease channel; the public listing readback had not picked it up at publish time, so indexing is pending (upload acceptance itself is confirmed).

## 0.2.0 — Prerelease

- Add a Worktrees sidebar beside Sessions and Tasks: create a checkout from a selected base, reuse an existing checkout/branch, or import a GitHub pull request through the T3 service; run up to four explicit model allocations in separate checkouts and compare their files or open individual chats/native diffs.
- Add the Worktree control to the message box, immediately after permissions, to pick root, a new checkout, an existing checkout/branch or a pull request for a new conversation.
- Review committed and local changes per checkout, apply selected files to another checkout after conflict checks, and run service-backed commit/push/PR actions; removal protects dirty/active/main checkouts and a missing checkout can be restored.
- Read and save worktree settings (project actions, setup wait/background behavior, base/origin defaults, branch prefix, submodules, worktree directory, cleanup policy) through native T3 settings; support per-worktree Conda environments with an automatic 24-hour-grace cleanup for extension-owned environments.
- Recognize Git common-directory identity so a linked-worktree window shows the whole project's conversations, worktrees and scheduled tasks; new chats may choose the open checkout, existing conversations keep their own.
- Minute-based shared refresh settings for usage and worktrees, including fractional intervals, replacing the old seconds-based usage-only interval.
- Published to the Marketplace prerelease channel with the owner's explicit authorization; prior implementation verification covered 377 deterministic tests, TypeScript, full build, three browser suites and isolated Linux VS Code checks, with a fresh-context regression review of the channel-only metadata delta before packaging.

## 0.1.23 — Release

- Quote selected user or assistant message text through the recoverable right-click menu. Quote opens the optional-comment editor; remove the floating Quote button and redundant Quote with comment action. Preserve user authorship in saved and sent quotes.

- Initialize Archive counts automatically from summaries in the background. Keep the shelf collapsed, show loading only during a request and support retry without blocking chat.

- Add date/time dropdowns with seven date examples and two time examples. Apply preferences live to message timestamps and date/time tooltips. Sessions older than 14 days show their full last-activity date and time on the existing second line.
- Single-click Sessions and Tasks entries to preview them in native VS Code tabs; double-click to keep them open. Reuse existing tabs, keep edited previews open, preserve drafts and restore the current History selection.
- Ctrl/Cmd+click an inline image reference to edit its caption with Preview, Save and Cancel. Preserve the attachment and native undo.
- Fit the selected-text context menu to its content and use the editor foreground for menu and composer text, retaining theme placeholder and selection colors.

- Same-version rebuild validation: 270 deterministic tests, TypeScript/build, both browser suites, isolated native VS Code preview/restoration checks and final independent regression review passed.
- Published the verified `target-installer/t3-vscode-0.1.23.vsix` to the stable Marketplace channel on 2026-10-18. SHA-256: `6faaa1b5d1acda97075d96ec024a7a64041c26ebe2669bf1a3aded18fc41755a`. Upload succeeded; the immediate public listing readback still showed 0.1.22, so Marketplace indexing remains pending.

## 0.1.22 — Release

- Use the standard icon-only Scheduled tasks header button, retaining its count in the tooltip. Match the Settled, Archive and settings row heights to the Sessions/Tasks tab strip at every interface font size.

- Keep subagents beneath their parent instead of counting them in Active, Settled or Archive. Remove duplicate “Parent session” entries; each ordinary conversation belongs to its own state’s section, including during search.

- Match Sessions search height and spacing to Tasks and keep the field and buttons stationary when entering or clearing text.

- Rebuild verification: 260 deterministic tests, TypeScript, full builds, both browser suites and focused Markdown-copy fixtures pass. Independent final regression review against `39759da` approves packaging after fixes to Markdown serialization and stale selection recovery.
- Show recorded local dates and times beside message footer actions: assistant Copy/Fork then time on the left, user time then Copy on the right.
- Add a floating sort menu beside the Sessions + button for last-activity date or title, ascending or descending; remember the choice while preserving pinned sessions and the existing tree and shelves.
- Recover the last valid selected passage by right-clicking its source again after dismissal, even when the native selection has cleared. Copy as plain text and Copy as Markdown join the quote options; no permanent quote button is added.
- Highlight all rendered search matches inside messages and code, with a stronger active match, while preserving the existing search layout and refreshing highlights through scrolling and streaming.

- Right-click selected response text for Copy as plain text, Copy as Markdown, Quote and Quote with comment; Shift+F10 and the Menu key open the same menu. A stray click used to dismiss the floating button with no way back to the quote short of reselecting the text. Quote inserts the quote straight away and never prompts, from the menu and from the floating button alike; the comment is added afterwards from the chip or the draft token, so it can no longer be lost to a dismissed dialog. Right-clicking an equation still shows the equation menu, and a selection that cannot be quoted still shows the platform's own menu, which is why Copy leads.
- Rename the floating Cite button to Quote, so the button and the menu item share one name.
- Open a reference in the message box with Ctrl+click (Cmd on macOS) rather than a plain click, and hold Ctrl to see the caret turn into a pointer. A plain click now only moves the caret, so a path can be retyped by hand — a file the suggestion list will never offer, such as one that is gitignored. This applies to file references, image references and quote tokens alike.
- Pass 259 deterministic tests, TypeScript checking, full builds and both headless browser suites. Fresh-context regression review of the Ctrl+click change verified every gesture in a real browser — plain, Ctrl, Cmd, middle, right, drag-select and double-click across all three reference kinds — and confirmed the new assertions fail against the previous behaviour. Its one blocking finding was documentation: the user guide still told readers to click an inline reference, which this release made inert. Also fixed from its notes: the accessible description named Ctrl on macOS, and the pointer cursor appeared on a disabled message box.
- Known behaviour change: a plain click inside an `@path` token leaves the caret in the token, so the suggestion menu opens for that partial path. That is useful when retyping a path, but it is new — the click used to navigate away instead.

## 0.1.21 — Alpha prerelease

- Render fenced code with a line-number gutter, optional soft wrap and a copy button. A wrapped line keeps its single number and the next line starts below the whole wrapped block, as a text editor does; wrap is per block, defaults on, and survives scrolling the block out of view. The header names the language in full — Python, TypeScript, LaTeX — or says Plain text for an unnamed fence.
- Collapse a sent message's attached file references into one row each, showing the path and a summary and expanding to the snapshot, so the words you typed are no longer buried in payload rendered at the same weight.
- Show every attached item as one uniform chip in a single wrapping row: images, files, quotes and file references share a height instead of an image being a preview card four times the size of a quote pill. Hovering or focusing an image chip enlarges it.
- Label a quote with its number and your comment, falling back to the quoted text in quotation marks when there is no comment; the chip slants and dims that fallback, so your words read upright and the assistant's lean. Numbers are derived from the draft and match the badges the sent message renders.
- Stop a web link in a response opening the browser before the host's prompt is answered. The link carried both a real href and a handler that called openExternal, so the page loaded whether or not you confirmed, and Cancel did nothing.
- Reclaim the wasted space in the side panel. The section-label band that repeated the selected tab is gone and its `+` sits beside the search field, which with the tighter header saves 56px above the first conversation. Rows give the title its own wrapping line and move status, age and icons below it, separated by a hairline at padding that follows the interface font size: a conversation row drops from about 50px to 35px and a scheduled task from up to 122px to 34px, while titles read about 40px wider.
- Halve the Account & Usage panel to about 186px: the reset time joins the value line with the bar beneath it, an unreported window is one line, and Status meters becomes an icon beside Refresh.
- Show the working badge in the sidebar for a subagent whose run is driven by its parent. Its own status lags that run, so the row read as idle while the transcript card showed it running.
- Make the list separator visible in light themes, where it was derived from a token that matches the sidebar background, and give the selected row an outline under high contrast, where the platform paints the selection background the same colour as the list.
- Add **T3 VSCode: Refresh Usage Meters** to the command palette, which refreshes the meter figures on demand instead of waiting for the interval. Configure Status Meters still only chooses which account the status bar shows.
- Keep native undo and redo working across programmatic edits to the message box. Pasting an image, inserting a quote, editing a quote's comment, picking a suggestion and adding an editor reference each replaced the whole box, which destroyed its history; every one is now replayed as a single edit the browser can undo.
- Preview a message in the navigation rail, and expand a quote when a search result inside it is opened, as the transcript renders them rather than as the stored text.
- Raise the usage refresh interval default from 300 to 600 seconds.
- Carries everything listed under 0.1.20, which was packaged but never reached the Marketplace.
- Pass 256 deterministic tests, TypeScript checking, full builds and both headless browser suites. Fresh-context regression review found four blocking defects, all fixed: a collapsed reference row's Open button was keyboard-inoperable, because the row's own key handler cancelled the nested button's activation; a long reference path could not shrink, pushing that button and the chevron outside the clipped card at sidebar widths; `scripts/verify-editor-chat.mjs` still queried a class this release deleted, so one assertion could never run; and the documentation carried a stale default, a retired limitation still advertised as present, a misfiled entry and an unreachable heading. The review also found that the sidebar and the subagent card still disagreed on two run statuses, which is the same defect this release set out to close, so they now share one predicate.
- Known limitations: undoing a pasted reference leaves its attachment in the draft, because the undo stack belongs to the message box rather than to the draft; removing a chip still clears that history, since focus is on the remove button; and `scripts/verify-response-layout.ts` fails roughly four runs in fifteen on a transcript-scroll race, measured identically on an unmodified build.

## 0.1.20 — Alpha prerelease

Published to the prerelease channel on October 11, 2026, though not in the way it appeared at the time: the upload returned an Azure DevOps outage page and a readback minutes later showed no 0.1.20, so it was recorded as never published and the work moved to 0.1.21. The Marketplace in fact ingested it, listing it at 23:52:34Z, 28 minutes after the apparent failure. Everything below therefore shipped in 0.1.20 and ships again in 0.1.21.

- Write a file chosen from the `@` menu as the same plain `@path` token the editor's Ctrl/Cmd+K uses, with a removable chip. It previously inserted a bare Markdown link that had no reference behind it, so clicking it in the message box did nothing.
- Keep the `@` visible in the sent message. File references now send as `[@path:12-40](uri#L12-L40)` rather than dropping the prefix. A path chosen from the menu is labelled with its workspace-relative path, as editor selections already were, so files that share a name stay apart.
- Open a referenced file from its draft token, its chip or the sent message. Directories now reveal in the Explorer instead of failing to open as a document.
- Send quoted assistant text verbatim. The previous escaping turned `(text)` into `\(text\)`, which the Markdown math normalizer then rendered as KaTeX, so quotes containing parentheses appeared as run-together italics or red errors; `[text]` became display math and broke the quote block apart.
- Replace the repeated `Assistant quote` links and the duplicated quote block below them with one numbered card per quote, collapsed to two lines, with an expand control and a source link. The message still carries a readable quote block for providers and other clients, which never expand `t3-citation:` links; the transcript hides it.
- Label quote tokens and chips with a preview of the quoted text instead of the word `Assistant quote`, and shorten quote reference ids so the draft stays readable.
- Collapse the runs of blank lines a quote carries when it spans blocks. A quote of a paragraph followed by a list arrived with four blank lines in it: the collapsed card now reads as one flowing paragraph, so neither visible line is spent on a blank, and the expanded card keeps one blank line per break along with any code indentation. Done when the card renders, which also fixes quotes saved earlier; changing the capture instead stopped this client resolving whole-message quotes that the T3 app keeps producing, so the capture is left as the faithful port it is.
- Search a quoted message as the transcript renders it, so results, previews and match order agree with what is on screen; open a result inside a quote and the quote expands to show it.
- Copy a message as it reads, with quotes in readable form rather than their citation URLs.
- Keep a quote expanded once opened, including while the transcript unmounts and remounts its row.
- Draw thematic breaks (`---`), which previously rendered as an unstyled browser default.
- Restore the composer caret in the same update that inserts a reference instead of a frame later, so typing immediately after pasting an image no longer lands back at the insertion point. Long-standing; `scripts/verify-ui.mjs` reproduced it at v0.1.19 and now pins the caret position in both directions.
- Pass 228 deterministic tests, TypeScript checking, full builds and the headless webview regression suite. Four rounds of fresh-context regression review found four blocking defects, all introduced by this change set: a whole-file `@` token claimed a longer path that extended it at a `.` boundary, so picking `@.env` then `@.env.local` sent two links to `.env`; the quote-stripping pattern exceeded the regular-expression size limit for a quote of a few thousand short lines, which would have thrown during transcript render; the line-based replacement for it then failed to hide the readable block whenever a comment contained a newline, which Shift+Enter in the comment box produces; and a change to how quotes are captured stopped 17 of 37 real message shapes resolving a whole-message quote saved by an earlier version or by the T3 app, which was withdrawn in favour of collapsing the blank lines at render. Known limitations: a quote chip no longer marks that a comment is attached except in its tooltip; search still indexes Markdown source, so a match inside link or emphasis syntax can preview text that is not on screen; and two pre-existing timing flakes in `scripts/verify-response-layout.ts` and the queued-message reorder check fail roughly one run in five, at this version and at v0.1.19 alike.

## 0.1.19 — Alpha prerelease

- Stop the periodic usage refresh from delaying sent messages. A refresh that falls due while a message is being sent or a response is running now waits for the session to go idle instead of competing with it, and is forced through only once the meters are five intervals stale.
- Refresh just the provider behind a single displayed meter instead of every configured provider; keep sweeping every provider when several meters are shown, so pinned accounts still advance.
- Pause automatic refreshes while no meter is displayed, and run the waiting refresh as soon as one appears instead of an interval later. Account & Usage then updates only when you refresh it.
- Spread each refresh with up to 20% random jitter, and raise the `t3-vscode.usage.refreshIntervalSeconds` default from 60 to 300 seconds. An interval you have already set is unchanged.
- Pass 222 deterministic tests, TypeScript checking and full builds. Fresh-context regression review found nothing blocking across three rounds. The first round's two behaviour findings (a swallowed connect refresh and starved pinned meters) are resolved above, and its optional suggestions are applied: a reconnect or a reappearing meter during a hung refresh is no longer swallowed by that refresh completing, and the archived-session and disabled-instance cases are now covered by tests. The third round reviewed that final state against `7e19b2d` and approved it; its remaining notes are non-blocking. Published to the Marketplace prerelease channel.

## 0.1.18 — Release

- Fix chat rows occasionally drawing over each other while a reply streams, such as a new question or response header covering the end of an earlier response with images.
- Clear leftover blank space below the last response after resizing a session.
- Refresh provider usage meters automatically once the extension connects and on an interval; add `t3-vscode.usage.refreshIntervalSeconds` (default 60, minimum 15; `0` disables periodic refresh).
- Pass 204 deterministic tests and TypeScript checking. Fresh-context regression review found no blocking regressions; published to the Marketplace release channel from `251cfec`.

## 0.1.17 — Alpha prerelease

- Show one changes box per response only when the agent made file changes; hide empty, loading and unavailable diff placeholders.
- Remove all manual-edit lists and counts from chat while continuing to exclude pre-response edits from agent diffs.
- Compare the final response checkpoint against its saved start snapshot so the single box includes the response's complete file changes.
- Pass 200 deterministic tests, TypeScript checking, full builds and browser regressions, including delayed completion and a single combined changes box. Fresh-context regression review against `b71e129` found no blocking regressions.

## 0.1.16 — Local response diff fix, unpublished

- Exclude saved manual edits made between responses from new response diffs, including edits within the same file; list pre-existing edits separately.
- Retain immutable native diffs across reloads. Mark attribution unavailable for responses without a pre-message snapshot, including older, queued, steered and externally started responses.
- Pass 198 deterministic tests, TypeScript, full builds and browser regression checks; obtain independent final regression approval before local packaging.

## 0.1.16 — Local resize fix, unpublished

- Fix persistent blank space below the last chat response after resizing a session by clearing temporary scroll-adjustment padding reliably.

## 0.1.16 — Alpha, release channel

- Add separate Sessions and Tasks managers with their own new-item buttons, independent project tasks and session groups for subagents and scheduled tasks.
- Remove the repeated project name above Tasks in a single-project workspace; retain project selection when multiple projects are available.
- Edit task prompts, models, ordinary advertised effort, schedules and result destinations on a sidebar page; preserve chat drafts and keep task saving separate from running.
- Show compact session activity ages and support model ordering with drag handles or Alt+Up/Down.
- Remove the T3 Web import button, Command Palette command and JSON import path; keep existing saved favorites, visibility and ordering.
- Match queued-message editing to the main composer's prompt font size and line spacing while retaining compact previews and the current draft.
- Preserve task drafts across reconnect and native sidebar navigation, and reject newly selected prompt-driven effort values that cannot be applied as saved task options.
- Pass 193 deterministic tests, TypeScript checking, full builds, browser suites and isolated native/task checks, including one GPT-6 Luna Low scheduled run; obtain independent regression signoff before packaging.
- Publish the reviewed v0.1.16 VSIX to the stable release channel by owner request, with manifest `preview: false` and no version bump; public Marketplace metadata now lists it with the uploaded package checksum.

## 0.1.16 — Initial local installer, unpublished

- Use selected composer text as a pasted image's description, preserving the filename when no text is selected and retaining attachment ownership and inline positions.
- Add model visibility and ordering controls, accurate visible-model counts and an explicit import of T3 Web's device-local favorites and model preferences.
- Pass 183 deterministic tests and both browser regression suites; resolve independent review findings for custom provider IDs and failed native preference writes before local packaging.

## 0.1.15 — Alpha, release channel

- Make the Windows `t3.cmd` and `.bat` pairing fix available on the release channel, using the same runtime as the working 0.1.14 preview.

## 0.1.14 — Alpha prerelease

- Publish the Windows pairing fix from the local 0.1.13 revision to the preview channel; the release channel remains on 0.1.13.
- Resolve Windows `t3.cmd` and `.bat` launchers through the command shell with escaped paths and arguments, while retaining direct execution for native executables, Linux and macOS.
- Cover CLI resolution, paths with spaces, pairing failures and the bearer exchange with regression tests; native Windows execution still needs verification.

## 0.1.13 — Local Windows pairing revision

- Fix automatic pairing with Windows `t3.cmd` and `.bat` launchers by resolving the CLI and escaping the shell command; retain direct execution for native executables, Linux and macOS.
- Keep version 0.1.13 for the local installer; this revision does not update the Marketplace package.

## 0.1.13 — Alpha, release channel

- Guide first connection through T3’s web/provider setup, keep the background service optional and enter Sessions automatically after connecting.
- Show accurate discovery/pairing diagnostics and copy startup commands for the configured T3 directory, preserving isolated development setup.
- Rename conversations by double-clicking the title; browse tab-local History and create fresh editor chats from the header, sidebar or Command Palette.
- Keep a permanent grouped Markdown toolbar, high-contrast input, model/effort/mode controls inside the composer, and a stationary Send button beside the existing Stop style.
- Add selection wrapping, automatic list numbering with undo, list continuation and indentation while preserving literal Markdown, paste, IME, autocomplete and send/queue/steer shortcuts.
- Recover text, references, cursor position and attachments after closing tabs or restarting; concurrent tab drafts and web UI drafts stay separate.
- Search complete history with one row per occurrence, matching chat fonts, persistent source/content filters and compact controls.
- Collapse search to a floating bar without blank pane space; switch Above/Side, expand directly to Side, and stack automatically in narrow editors.
- Show Working as soon as dispatch succeeds, keep all assistant prose visible, and fold only thought/tool groups separated by messages and steers.
- Use one assistant header per run, a status-only pinned Working header, dense message gaps and one capability-gated fork at the end of a settled run.
- Keep the account refresh/update time and shorten its settings link to **Status meters**.
- Release version 0.1.13 on the Marketplace release channel; no new prerelease is published.

## 0.1.12 — Alpha prerelease

- Insert editor selections at the last-used chat's prompt cursor with Ctrl+K (Cmd+K on macOS), retaining Alt+K.
- Show readable file/range references inside the prompt and preserve exact unsaved source text when sending.
- Exclude removed file references from the sent context and keep each chat's draft independent.
- Move development setup and VS Code testing instructions into a separate guide.
- Set the Marketplace publisher to `hungtienhuang` for the first public prerelease.

## 0.1.11 — Alpha preview

- Insert assistant quotes at the prompt cursor and preserve inline source links when sending, queueing or steering.
- Keep comments editable and remove quote references without sending unused quote data.
- Use one version from package.json throughout documentation, installers and Marketplace metadata.
- Add screenshots captured from the extension with prepared demo conversations.

## 0.1.10 — Alpha preview

- Remove the two-column reader, its layout controls and its settings to keep chat virtualized at every editor size.
- Retain wide-equation scrolling, floating previews and LaTeX/MathML copying.
- Use localhost for local browser links so an existing paired browser session can be reused.
- Prepare numeric status versioning, prerelease packaging, listing metadata, licensing and support documentation.

## 0.0.9 — Local preview

- Move chat into independent editor tabs and consolidate account usage in the sessions sidebar.
- Reveal existing conversation tabs from session links and input notifications.
- Fix saved-turn diff ranges and improve expanded command readability.
- Add image references at the cursor and preserve attachment ownership when inserting another image.
- Show only reported usage windows and group native settings by purpose.
- Introduce the two-column reader experiment, removed in 0.1.10 after performance feedback.

## 0.0.8 — Local preview

- Add interactive HTML, Mermaid, KaTeX and authenticated media rendering.
- Add image clipboard paste, local file picking and sent-image thumbnails.
- Add nested subagents, live status cards and parent conversation navigation.
- Add the versioned feature inventory and fresh-context regression review requirement.

Earlier changes are recorded in [the feature history](docs/feature-history.md).

# Epics panel for Claude Code — design

Date: 2026-12-05. Status: approved by the owner on 2026-12-05, built and in use. The look was first drawn as a clickable HTML prototype on a snapshot of the owner's real epics; it is not kept in this repository.

## Intent

The owner runs large pieces of work as GitHub epics (wayfinder maps and implementation epics with sub-issues). An orchestrator session starts one Claude Code session per ticket, in waves ordered by blocking links. To see where an epic stands today he opens the session, then GitHub, finds the epic and reads it there. That is slow, and GitHub does not show which sessions are working, idle or waiting for him.

He wants one panel inside the Claude desktop app (Code tab) that shows every open epic across his projects, the tickets of an epic in the order they can run, what is done, what is blocked, and which session is on which ticket in what state, with a click to jump into that session.

## Goals

1. One command opens a full-window panel in any desktop session.
2. The panel lists **all open epics** of the owner's projects, grouped by project, each with progress (done / total) and marks for sessions that work, wait for him or sit idle.
3. For the chosen epic it shows the tickets as a **top-down flowchart** ("Схема") or as a **wave board** ("Доска волн"); a switch in the panel header changes the view and keeps the chosen epic and ticket.
4. Every ticket shows one status that merges GitHub and session state (table below).
5. A click on a ticket opens a **floating card** that never moves the content under it: short facts, "Открыть сессию", "Открыть в GitHub".
6. Data refreshes by itself while the panel is open and shows when it was last refreshed.

## Non-goals (first version)

- The side-panel tree, the "what needs attention" list and the small widget shown in the prototype. They come later, once the full-window view is in use.
- Starting, stopping or messaging sessions from the panel. The only session action is "open".
- Writing anything to GitHub. The panel is read-only.
- Epics inside epics: a sub-issue that has sub-issues of its own is drawn as one ticket.
- Collapsing long single chains in the flowchart. (Done later, on 2026-12-05.)
- Surfaces other than the desktop app. In a terminal, VS Code or the phone the command answers with one line saying the panel is desktop-only.

## Anti-goals

- A panel that shows stale data as fresh. Every view carries the refresh time; data older than its refresh period after a failed refresh is marked as stale.
- Any cost while the panel is closed: no polling, no GitHub calls.
- Guessing silently. Every session shown on a ticket carries the rule that put it there, and a link that the brief merely mentions never binds a session.

## Constraints

- It is a **mod** (a Claude Code plugin with a hooks module) for the desktop app. Engine version at design time: 2.1.335.
- The mod API is cell-based (Ink-like `Box` / `Text` / `Button` / `Link`, sizes in character cells) plus `Svg` as a non-clickable image. There is no DOM.
- The `claude` binary on the owner's PATH is 2.1.325 and rejects valid mods of this engine. Validate and test with the app's own engine: `~/Library/Application Support/Claude/claude-code/<version>/<hash>/claude.app/Contents/MacOS/claude` (`plugin validate`, `plugin test`), picking the newest version folder.
- The mod-authoring reference (types, examples, rules) is the built-in `plugin-authoring` skill of Claude Code; load it before writing mod code.
- The owner's coding rules apply: TDD, no single-line `if` without braces, documents and comments in English, UI strings in Russian. (Since 2026-12-05 the UI speaks twelve languages, Russian among them: see "Language" below.)

## What the probe proved

A throwaway probe mod (not kept in this repository) ran in the owner's desktop app on 2026-12-05:

| Question | Result |
| --- | --- |
| Can a mod list the app's sessions? | Yes. `$.mcp.call('ccd_session_mgmt', 'list_sessions', { limit })` returns JSON text: `sessionId` (`local_…`), `title`, `cwd`, `branch`, `state` (`needs_input`, `failed`, `working`, `unread`, `idle`), `isArchived`, `startedBy`, `name`, `link` (`claude://…`), `lastActivityAt`. The list leaves out the calling session; `get_session` with `session_id: "self"` returns it. |
| Can a mod run `gh`? | Yes. `$.process.run(['gh', 'api', 'graphql', …])` works with the owner's login; `gh` is on the mod's PATH. |
| Does a click open another session? | Yes: a `Button` that calls `$.mcp.call('ccd_window', 'open_session_in', { session_id, target: 'focus' })`, confirmed by the owner and by the probe's press log. A `Link` with the session's `claude://` link is not a way: the engine's test kit shows the desktop surface draws only `https:` links as links (found while building the card). |
| Does a full-window pane open? | Yes. `$.ui.open({ id, title, placement: 'full' })` → `isPlaced: true`; the render hook gets `placement: "full"`, `bodyColumns` (206 in the owner's window) and a scroll window. |
| Shared storage between sessions? | Yes. `$.store` set/get works. |

Not yet looked at: whether an `Svg` strip stretched to a `Box` lines up with the cell-sized boxes above and below it, and how the absolutely positioned card looks. See "Left to the builder".

## Approaches considered

1. **Mod inside Claude Code (chosen).** A pane in the app, opened by a command, reading GitHub through `gh` and sessions through the app's own session list. It is the only option that gives a panel in the app, live session states from an official source and click-to-open. Cost: a new API with a small drawing vocabulary.
2. **Local web page.** A small local server and a page shown in the app's browser pane or Chrome. Any visual is possible and it could reach the phone later, but session states would come from the app's undocumented files, the server must be kept running, and it is a browser tab, not a panel.
3. **Slash command that makes Claude draw the tree in chat.** Ready in an hour, but not live, and every look costs a turn.

The owner chose 1, then chose "full window only" for the first version, with both the flowchart and the wave board behind a switch.

## What the owner decided

- Mod inside Claude Code.
- The list shows all open epics, not only those with a live session.
- First version: the full-window view only.
- Both views of an epic stay, with a switch between them.
- Ticket details appear as a floating card that does not push the content down, with short facts and the two buttons.
- The mod is a separate project with its own GitHub repository.

## Design

### Data

**Epic**: an open GitHub issue with at least one sub-issue (native sub-issues). Labels do not matter (`wayfinder:map`, `epic` or none). Its **tickets** are its sub-issues; **blockers** are the native `blockedBy` links.

**Repositories to scan**: every repository that a non-archived session of the last 30 days lives in. The repository of a session is resolved from its `cwd` with `git -C <cwd> remote get-url origin` (worktrees included) and cached per folder. A folder that no longer exists, or has no GitHub remote, is skipped.

**GitHub read**, per repository, through `gh api graphql`: open issues (paged) with `subIssuesSummary`; for those with sub-issues, the sub-issues with number, title, state, labels and `blockedBy { number state repository }`. The first 100 sub-issues of an epic are read.

**Derived per ticket**

- *Wave*: 1 + the highest wave among its blockers inside the epic; no blockers → wave 1.
- *Open blockers*: its blockers that are still open, inside the epic or outside it. A blocker outside the epic is not drawn but counts and is named in the card.
- *Holds*: the number of open tickets that depend on it, directly or through a chain.

**Status of a ticket**, first match wins:

| Status (UI text) | Rule |
| --- | --- |
| сделано | the issue is closed |
| ждёт вас | a bound session is `needs_input` |
| ошибка | a bound session is `failed` |
| работает | a bound session is `working` |
| закончила, не прочитано | a bound session is `unread` |
| сессия простаивает | a bound session is `idle` |
| заблокирован | no bound session and at least one open blocker |
| ваш шаг | no bound session, no open blocker, label `ready-for-human` |
| готов к запуску | no bound session, no open blocker |

With several sessions on one ticket the status follows the session highest in this table; the card lists all of them. The orchestrator's state never sets a ticket's status.

### Binding sessions to tickets

A session may be bound to one ticket, to several, or to an epic. The rules run in this order, the first that gives a result wins, and the binding remembers which rule gave it.

1. **Brief link (self-report).** The mod runs in every session. When a session's first prompt starts with one of the commands below, the mod takes the issue link from that command's own arguments and stores `{ session id (local_…), repository, issue number, rule }` in `$.store`:
   - `/mattpocock-skills:implement <ticket link>` → that ticket;
   - `/mattpocock-skills:wayfinder <map link> <ticket link>` → the ticket, the second link;
   - `/orchestrator <map or epic link>` → that epic.

   Nothing else in the prompt is read: not its body, not the background, not a link to a blocker or to the epic. A first prompt that starts with anything else gives no brief link.

   A session whose first prompt the mod never heard (it started before the mod was loaded in it) gets the same rule from its transcript. While the panel is on screen, at its first session tick and then at most once a minute, the mod takes the recent sessions in a scanned repository that have neither a stored brief nor a mark of their first prompt, and reads each one's first message once through the app's `list_events`, paging back to the oldest page. The command is taken from that message's `<command-name>` and `<command-args>` tags (a command the person typed), or from the line under the last «Task:» when the message opens with «Background (from the session that started this one):» (a session another one started; the background is not read). The brief found is stored as a heard one is, and the session is marked as having had its first prompt, brief or not, so it is never read again. A session with no message yet, or whose transcript the app refuses, is tried again next time; one longer than ten pages of 1000 messages is marked with no brief. (Added on 2026-12-05: the owner's sessions were nearly all started before the mod, so the card showed «Сессия: нет» for tickets that had one.)
2. **Title.** Every `#<n>` in the session title, within the session's repository, where `n` is an open epic the panel knows or one of its tickets. A title with several numbers binds the session to each of them.
3. **Branch.** A number in the branch name (`claude/22-…`, `claude/wf-140-…`), same condition.

**The orchestrator of an epic**, first match wins:

1. The session that started the sessions bound to the epic's tickets: their `startedBy`. When they name different sessions, the one named most often; on a tie, the most recently active.
2. A session bound to the epic's own number by the three rules above; of several, the most recently active.

The heading shows one orchestrator. Archived sessions are ignored everywhere. The card names the rule behind every binding ("по ссылке в брифе", "по названию", "по ветке"), and the orchestrator line says "запустила сессии тикетов" or names the rule.

### The panel

> The looks described below were revised on 2026-12-05 after the owner's first look, in three passes: ticket cards instead of character frames, thin straight lines, a `Select` of epics and a one-row header beside the chat, epic rows with a `Progress` on the whole window; then a status stripe on cards, a tighter chart, single chains folded into one card; then links lit with the chosen ticket's chain, the start block back, cards three cells tall, the whole card a press target. The code is the current word on how the panel looks; this section stays as the record of what was first approved.

Opened by the «▦ Эпики» button in the band above the prompt, or by the slash command `/epics`, as a pane beside the chat (the owner asked for a button on 2026-12-05; seating it beside the chat is a probe of how that reads). A header button «На всё окно» seats it on the whole window and «Сбоку» brings it back. Beside the chat the list of epics sits above the chosen epic; minimized to a widget the pane shows one line per epic. Closed by the app's own close control or Esc. Layout on the whole window:

- **Header**: title, the switch "Схема / Доска волн", the checkbox "скрывать сделанное" (on by default), refresh time, a refresh button.
- **Left column**: epics grouped by project (repository name). Each row: number, title, progress bar, done / total, marks with counts for "ждёт вас", "работает", "ваш шаг", "готов к запуску", "простаивает". Epics whose tickets are all closed stay in the list, marked "можно закрывать".
- **Right side**: the chosen epic's heading (title, project, progress, its orchestrator session with state and an "Открыть сессию" button), then the chosen view.

**Flowchart ("Схема")**: top-down. A start block with the epic's number, title and done / total; under it rows of ticket blocks, one row per wave, the blocks of a row side by side; lines for blocking links. Only links not implied by a longer path are drawn (transitive reduction). With "скрывать сделанное" on, closed tickets are left out and waves are counted among the open ones, so the first row is what can run now. A block shows number, status mark and text, and the title cut to one line; its colour accent follows the status. Choosing a block marks the chain it waits for and everything it holds.

**Wave board ("Доска волн")**: one row per wave with a label ("сейчас", "впереди", "сделана") and the tickets as cards that wrap. A finished wave is one collapsed line while "скрывать сделанное" is on. A card shows number, status, title in two lines and the open blockers.

**Canvas and zoom** (added 2026-12-07): the flowchart is a canvas, as in Figma. It is drawn in a window that takes all the room the pane leaves under the heading, over the chart moved by `view.pan`; what lies outside is cut off (`overflow: "hidden"`). The chart may be pushed anywhere, past the window's edges too, so long as ten columns and three rows of it stay in view, so a chart that fits can still be moved about. A drag anywhere on the chart, on a card too, moves it under the pointer; a click, the button down and up without travelling half a cell, still chooses a ticket, now as the button comes up. The wheel over the chart moves the window as many rows as the turn counts (the desktop sends several at a time as the wheel speeds up), sideways with Shift; the wheel does not zoom (below). The zoom has five levels, 50 % to 150 %: the surface counts in cells and cannot scale what it draws, so a level is a card width and a level of detail (at 50 % a card is one line in smaller words, at 150 % it is 46 cells wide with three title lines). It sizes the wave board's cards too; the board scrolls with the pane and is not panned. The header has `−`, the percentage (back to 100 %) and `+`; once a click gave the chart the keys, `+`, `-`, `0` and the arrows do the same. The zoom is kept for the next session with the view and the filter; the window starts at the chart's corner again on another epic, view or filter.

How it is built, and what the desktop app proved to do when it was tried (2026-12-07, with a journal of what reached the mod):

- **The chart draws itself.** The pane is redrawn from the hooks module ten times a second at most, too few for a drag. So the flowchart is one `Client` (`src/view/chart.tsx`): the hooks module lays it out and makes every card's face (`ticketFace`, `chainFace`: words in the panel's language, colours) and hands it over as data; the module draws it with the same `drawFace` the board uses, moves it under the pointer frame by frame, and posts where it was left when the button comes up, or the ticket under the pointer on a click. A surface module runs where the panel's language is not set, which is why the faces are made in the hooks module.
- **A `Client` sized `100%` in an absolutely placed Box is one row tall** on the desktop (the width stretches, the height does not): every `Client` is given its size in cells.
- **The wheel**: `ui.scroll` carries the turn's rows (several at a time as the wheel speeds up), but neither modifiers nor a sideways move, and on the desktop no `pointer` either; a `Client` hears no wheel. So the chart reports what the pointer is over and whether it last saw Shift held (pointer events carry the modifiers), and the `ui.scroll` hook reads that.
- **The desktop scrolls the pane itself**, whatever the `ui.scroll` hook answers, and tells the mod of a wheel turn only through that scroll: `ui.scroll` is raised as the pane's scroll offset changes, so a pane with nothing to scroll hears no wheel at all. An answer that moves the offset (`next({ ...e, offset })`) is scrolled to. So with the chart on show the panel lies between an empty row above and one below (`SLACK`), the pane is held a row down, and every turn is the chart's while the hook puts the pane back there. The rows above the chart are a guess; what a turn reports past the body (`contentRows - bodyRows`, less the slack) is taken off, or given back to, the chart's room from then on, by the pane's seat. The pane may still twitch by a row as it is put back: the mod cannot keep the desktop from scrolling it. On the board the pane scrolls as before.
- **No zoom by the wheel.** Ctrl with the wheel zoomed at first, as in Figma, and was taken out at the owner's word: the desktop scrolls the pane before the mod hears of the turn, so every zoom step shook the pane by a row, and Ctrl itself is known only from the pointer's last move (a `Client` hears no Ctrl pressed alone and no wheel). The header's buttons and the chart's keys zoom.

**Floating card**: appears at the top right of the right side, over the content, and stays in view while the view scrolls. It holds number and title, epic, type (label), status, "ждёт" (open blockers), "держит" (count), the session(s) with state, and the buttons "Открыть сессию" (only with a session) and "Открыть в GitHub". A close control or a second click on the ticket hides it. Opening and closing it must not move anything else. The flowchart keeps a free gutter for the card when it is narrower than the pane.

**Opening a session**: `open_session_in` with `target: "focus"`; if the call is refused, the card says so and shows the session's `claude://` link as plain text to copy (the desktop surface makes links only of `https:` addresses).

### Language

Added on 2026-12-05 at the owner's request: English and the ten most spoken languages after it, by total speakers. Russian is one of those ten; German, the next one, takes its place in the list, so the panel speaks English, Russian, Mandarin Chinese (simplified), Hindi, Spanish, Arabic, French, Bengali, Portuguese, Urdu, Indonesian and German.

- Every word lives in one dictionary per language, `src/i18n/<code>.ts`, typed by `src/i18n/strings.ts`, so a dictionary that misses a word does not type-check. Marks, colours and the layout of figures (`#723 … · ✓ 2/8`) are the same in every language and stay in `src/text.ts`, which exports `T`, the words of the chosen language, as a live binding.
- A count of tickets ("держит 3 тикета") is a function of each dictionary, since the form of the word follows the number differently in each language (Russian three forms, Arabic one, two, a plural for 3–10 and the singular from 11).
- The language is the mod's `language` option (`userConfig`, a picker over `auto` and the twelve codes). On `auto`, the first match wins: Claude Code's own `language` setting, read as a name (`russian`, `Español`, `中文`) or a tag (`pt-BR`); the system's locale (`Intl`); English. The option is read when the module loads, the setting when the session starts.
- Notes about repositories are stored as text in the snapshot, so after a change of language the old ones stay until the next GitHub read replaces them.
- Arabic and Urdu are right-to-left. The panel is laid out in cells, left to right; the app draws each text's direction itself.
- The tests pin Russian (`src/test-kit.ts`), the language they were written in; the language tests name their own.

### Refresh

While the pane is shown: sessions every 5 seconds, GitHub every 60 seconds, both at once on open and on the refresh button. GitHub results are cached in `$.store` per repository with a timestamp, so several sessions with the panel open share one read (a cache younger than 30 seconds is reused). Nothing runs while the pane is closed.

### Errors

- `gh` missing or not signed in → the panel says so with the command to fix it, and still lists sessions.
- A repository that cannot be read → skipped, named in a note at the bottom of the left column.
- A refresh that fails → the last good data stays, marked as stale with its time.
- No epics → an empty state that says where epics come from (an open issue with sub-issues in a repository of a recent session).

### Where it lives and how it is installed

- A separate project with its own GitHub repository, `MasterRok/claude-epics-panel`. The plugin (name `epics`) sits at the repository root (`.claude-plugin/`, `hooks/`, `src/`, `types/`), next to `docs/`.
- The repository is also the plugin's marketplace (`.claude-plugin/marketplace.json`), so it installs with one line: see the README.
- While developing, a working copy is loaded into every desktop session through `CLAUDE_CODE_PLUGIN_DIRS` in the `env` block of `~/.claude/settings.json`.

### Tests

Pure logic is separated from drawing and test-driven: waves, transitive reduction and layout; status derivation; session binding (the three rules and the orchestrator rule, with fixtures shaped like real session titles, branches and `startedBy` links); parsing of the `gh` output. Pane behaviour (render tree for a fixture, press on a ticket opens the card, switch keeps the selection) goes through `claude plugin test`.

## Left to the builder

- **Where the brief link is read from.** The probe did not hook a first prompt, so spike this before the binding module: does a `prompt.submit` hook see a first prompt that is a slash command with its arguments, including in a session another session started (`start_session` passes `prompt` and `background` separately)? If it does not, read the session's own first user message through `$.session.messages()` once the first turn has run. Rule 1 is dropped only if neither works; rules 2 and 3 and the orchestrator rule do not depend on it.
- **How the flowchart lines are drawn.** Ticket blocks are `Box`es with a `Button` (cell-sized, clickable). For the lines, first look at the probe pane: if the `Svg` strip stretched across a 70-column `Box` meets the three boxes above it and the one below, draw lines as `Svg` strips between rows, with pass-through segments for links that skip a row. If it does not line up, draw orthogonal connectors in cells (borders or box-drawing characters in a `mono` Box). Either is acceptable; curved lines are not a requirement.
- The floating card's exact offsets and the gutter width, in cells.
- Block and card sizes in cells for the owner's window (206 body columns) and a sensible minimum.
- File layout of the mod, state shape (`$.state` contract), the `gh` query text, paging.
- Whether the repository scan needs a manual include/exclude list; add one only if the automatic rule shows the wrong set.

## Calls made by the designer (not asked of the owner)

1. The command is `/epics`; no button above the prompt in the first version.
2. An epic is any open issue with sub-issues, labels ignored.
3. Repositories come from sessions of the last 30 days.
4. Sessions bind to tickets by the link in the starting command's arguments, then title, then branch; an epic's orchestrator is found through `startedBy` first.
5. Refresh periods: 5 s for sessions, 60 s for GitHub.
6. The project first lived in a private repository (the prototype carried ticket titles of a private repository); it was published as `claude-epics-panel` with made-up test data and without the prototype.
7. Desktop app only.

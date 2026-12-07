# claude-epics-panel

An epics panel for the Claude desktop app (Code tab). The mod shows every open GitHub epic in the repositories you work in, the tickets of an epic in the order they can run, what is done, what is blocked, and which Claude Code session is on which ticket in what state. A click opens that session.

The panel speaks English, Russian and the ten most spoken languages after them: Mandarin Chinese, Hindi, Spanish, Arabic, French, Bengali, Portuguese, Urdu, Indonesian and German (see [Language](#language)).

Inspired by [Matt Pocock's skills](https://github.com/mattpocock/skills), which I like a lot: the panel grew out of running epics with his `implement` and `wayfinder` skills and extends that workflow with a view of the whole epic. It is my own project, not made or endorsed by Matt Pocock (see [Credits](#credits)).

## What you need

- The Claude desktop app, Code tab. The panel draws only there; in a terminal, VS Code or the phone `/epics` answers with one line saying so.
- The GitHub CLI `gh`, installed and signed in (`gh auth login`). The panel reads GitHub through it.
- Epics as GitHub issues with native sub-issues. Any open issue with at least one sub-issue is an epic; its sub-issues are its tickets, and the native "blocked by" links order them.

## Install

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `MasterRok/claude-epics-panel`, then Add plugin.

At the prompt of a terminal session:

```
/plugin install epics --marketplace MasterRok/claude-epics-panel
```

Answer `y` to add the marketplace, then pick a scope (the user scope is the first and loads the mod in every session).

From a shell:

```bash
claude plugin install epics --marketplace MasterRok/claude-epics-panel
```

A mod installed at the user scope from a terminal loads in the desktop app's sessions too. To update later: `claude plugin update epics`, then `/reload-plugins` or a new session.

## Using it

- Press «▦ Epics» above the message box, or run `/epics`: the panel opens beside the chat.
- It opens on the epic of the session you press it in: the epic of the ticket that session works on, else the one it orchestrates, else the first epic of its repository.
- «Full window» in its header gives it the whole window, «Beside chat» brings it back.
- «Flowchart» (top-down) and «Wave board» switch the view of the chosen epic; a click on a ticket opens its card with «Open session» and «Open in GitHub».
- The flowchart is a canvas: drag it anywhere to move it, as on a phone; the wheel over it scrolls it (sideways with Shift). `−` and `+` in the header zoom, from 50% to 150%, and the percentage between them goes back to 100%. Zoomed out a card is one short line, zoomed in it is wider and shows more of its title; the zoom sizes the wave board's cards as well and is kept for the next session. After a click on the chart, `+`, `-`, `0` and the arrow keys work too.
- What one session read last is kept for all of them: the panel opens at once on that, under its own time, and then reads GitHub again.

## Language

The mod's `language` option picks the panel's language: `auto` (the default), `en`, `ru`, `zh`, `hi`, `es`, `ar`, `fr`, `bn`, `pt`, `ur`, `id` or `de`. On `auto` the panel follows, first match wins:

1. Claude Code's own `language` setting (the language Claude answers in), a name such as `russian` or `Español` or a tag such as `pt-BR`;
2. the system's language;
3. English.

Set the option in the `/config` menu of a terminal session (the row «Language» of the epics plugin), or in `~/.claude/settings.json`:

```json
{ "pluginConfigs": { "epics@claude-epics-panel": { "options": { "language": "ru" } } } }
```

The key is `epics@claude-epics-panel` for the installed mod and `epics` for a working copy named in `CLAUDE_CODE_PLUGIN_DIRS`. A new session, or `/reload-plugins`, picks up the change. Arabic and Urdu are drawn as the app draws right-to-left text in its cells; the panel's layout stays left-to-right.

## How it works

- **Which repositories.** Every repository that a non-archived session of the last 30 days lives in, found from the session's folder (`git remote get-url origin`, github.com only).
- **What it costs.** While the panel is open it reads the session list every 5 seconds and GitHub every 60 seconds, about 2 points of the hourly GraphQL quota per repository a minute. While it is closed nothing runs. A session that started before the mod was loaded in it has its first message read once, at most one round a minute, to find its brief (below).
- **Ticket status.** One status per ticket merges GitHub and the session on it: done, waiting for you, failed, working, finished unread, idle, blocked, your step (label `ready-for-human`), ready to start.
- **Which session is on which ticket**, first match wins:
  1. The link in the command a session was started with: `/mattpocock-skills:implement <ticket link>`, `/mattpocock-skills:wayfinder <map link> <ticket link>` or `/orchestrator <epic link>`. The mod hears it as the session starts; for a session that started before the mod was loaded, the panel reads it once from the first message of the session's transcript.
  2. `#<number>` in the session's title.
  3. A number in the session's branch name (`claude/22-…`).

  The first rule follows one particular workflow; without it, put the ticket's number in the session title or branch.
- **An epic's orchestrator** is the session that started the sessions on its tickets, else a session bound to the epic's own number.

`docs/design.md` has the full design: the data rules, the statuses, the binding rules and what the mod API proved able to do.

## Working on it

The mod is the repository root (`.claude-plugin/`, `hooks/`, `src/`, `types/`), and the repository is its own marketplace (`.claude-plugin/marketplace.json`). Tests and validation run on the engine the desktop app ships (on macOS), through a wrapper that finds it:

```bash
scripts/engine.sh plugin test .
```

```bash
scripts/engine.sh plugin validate .
```

To run a working copy in every desktop session, name its folder in `CLAUDE_CODE_PLUGIN_DIRS` in the `env` block of `~/.claude/settings.json` (and leave the installed copy out, so the mod is not loaded twice); a session loads it when it starts.

## Credits

This mod is inspired by [Matt Pocock's skills](https://github.com/mattpocock/skills) and built to extend what they do: his skills run the tickets, the panel shows the whole epic and the sessions on it. The `/mattpocock-skills:implement` and `/mattpocock-skills:wayfinder` commands and the `wayfinder:*` labels the panel recognises come from his skills and belong to him; the panel only reads them. The panel itself is an independent project by MasterRok, not affiliated with or endorsed by Matt Pocock.

## License

MIT

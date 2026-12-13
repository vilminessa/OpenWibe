# OpenWibe

A GUI plugin for OpenCode Desktop (OpenCode V2): it shows how many subagents are running across the project and adds a floating widget and a side panel with agents, git and commit graph views.

OpenWibe is built against the experimental GUI plugin API (`@opencode/plugin/gui`).

## Features

- **Running-subagent counter**, shown in the session header, at the end of the side panel's tab strip, and in the titlebar pill. The titlebar pill is always visible for an open session (even at zero) and toggles the OpenWibe widget.

  The count covers the whole project, not just the current session: it walks the project's root sessions, reads their subagent jobs from the server's synced data, and counts each job once. It updates reactively with the server data; nothing is polled.
- **Floating widget** docked in the bottom-left corner of the main window (the same overlay mechanic as `opencode-quota-desktop`): a draggable, collapsible card with the Agents, Git and Graph views, plus a launcher pill when it is closed. Its position, open state, collapsed state and active tab are stored globally.
- **Side panel** (`wibe`, right side) with the same three tabs, kept as an alternative entry point:
  - **Agents** — a server-wide overview of running subagents: the global total on top, then collapsible project sections with their worktrees (a single worktree is shown inline under its project, several get collapsible sections). Click a subagent to open its session.
  - **Git** — a worktree selector, a lazy file tree with VCS change markers (added / modified / deleted) plus per-file and per-directory `+add −del` totals, a summary, and a detail view with the selected file's diff. It refreshes on server file and VCS events, with a manual refresh button.
  - **Graph** — the commit history drawn as a lane graph, with a switch between all branches and the current branch, ref badges, author, relative time and paged loading.
- Panel launchers in the panel's "+" menu, an `Open the OpenWibe panel` command, and a `Toggle the OpenWibe widget` command in the command palette.
- **Subagent badges on the native session tabs** (a DOM integration, since the host has no tab-label API): the number of running subagents of a tab's project is drawn in the tab's corner, updated through a `MutationObserver` without polling. It degrades silently if the host markup changes.
- **Animated change counters** in the git tree: an updated `+add −del` value blinks in while the previous one fades out upward; directories show their totals.
- English and Russian UI (i18n `en` / `ru`).

## Requirements

- OpenCode Desktop (OpenCode V2) with a GUI plugin host compatible with `@opencode/plugin` ^2.5.1.
- [Bun](https://bun.sh) for installing, building and testing.

`effect` is a peer dependency provided by the host. `@opencode/client`, `solid-js`, `vite`, `vite-plugin-solid`, `typescript` and the `@types/*` packages are dev dependencies used to build the plugin.

## Installation

OpenWibe is installed as a local plugin: build it from source, then point the global OpenCode config at the directory.

1. Install dependencies and build the GUI bundle:

   ```sh
   bun install
   bun run build
   ```

   The build output (`dist/`) is not checked in, so this step is required after a fresh checkout.

2. Add the plugin to the global OpenCode config (`~/.config/opencode/opencode.json` or `opencode.jsonc`):

   ```jsonc
   {
     "plugins": ["C:/projs/OpenWibe"]
   }
   ```

   Use the absolute path of the plugin directory (the one containing `package.json`). OpenCode Desktop reads GUI plugins only from the global config, not from a project config.

## Development

```sh
bun run dev        # vite build --watch: rebuilds dist on change, so Desktop picks up the new GUI
bun run typecheck  # tsc --noEmit
bun run test       # bun test
bun run build      # one-off build
```

### Project structure

```
src/
  gui.tsx                 plugin entry
  gui/
    definition.ts         i18n declarations
    window.tsx            setup: registers the counter and the panel
    register-counter.tsx  subagent counter contributions
    register-panel.tsx    panel, tabs, launchers, palette command
    register-widget.tsx   floating widget registration and commands
    counts.ts             subagent aggregation per project and worktree
    project.ts            project scope of a session
    subagents.ts          subagent job -> activity
    worktrees.ts          path normalization and worktree matching
    git.ts                VCS status aggregation and path helpers
    components/
      SubagentBadge.tsx
    widget/
      WibeWidget.tsx      draggable floating card and launcher pill
      store.ts            global widget state (position, open, tab)
      style.ts            widget CSS
      place.ts            viewport clamping
    graph/
      GraphView.tsx       commit graph tab
      contract.ts         Ipc contract for git log
      main.ts             main-process provider that runs git
      log.ts              git log arguments and parsing
      lanes.ts            lane layout for the graph
      graph-style.ts      graph CSS
    panel/
      AgentsView.tsx      worktrees, branches and running subagents
      AnimatedChange.tsx  animated +add −del counter
      GitView.tsx
      GitTree.tsx
      use-worktrees.ts    shared worktree list cache
      use-panel.ts        optional panel frame
      debounce.ts
      sync-retry.ts       bounded retries for VCS syncs
      tree-style.ts       tree and diff CSS
      rows.ts
    tab-badges.tsx        subagent badges on the native session tabs (DOM integration)
    tab-match.ts          tab title to session matching
    tab-style.ts          tab badge CSS
    i18n/
      en.ts
      ru.ts
```

The build outputs a single CommonJS GUI bundle, `dist/gui-experimental.cjs`, exposed as the `openwibe/gui-experimental` export.

## How it works

- **Data.** Everything comes from the client's reactive server data (`Data`): sessions, jobs, project and worktree information, VCS status and file listings. The views read it through memos, so they update when the server's stores change; there is no polling.
- **Counter.** `counts.ts` reads the job list of each root session of the project (the list already covers the session's subtree), keeps running subagent jobs that have a child session, counts each job once by its ID, and files it under the most specific worktree containing the child session's directory. The header badge, the tab-strip badge and the titlebar pill all render the same aggregation.
- **Panel.** `register-panel.tsx` registers a `Panel` in the `side` region (id `wibe`, width 380) with the Agents and Git tabs; on narrow screens the host shows a mobile view with a local tab switcher. Worktree lists are cached per project (keyed by server) for 30 seconds and shared between the views; git status requests follow a debounced worktree selection and run only while the tab is visible.
- **Widget.** `register-widget.tsx` renders `WibeWidget` from the `window.bottom` slot as a `position: fixed` overlay, like the quota card of `opencode-quota-desktop`. The card is dragged by its header, clamped to the viewport on resize, state changes and content growth, and its state lives in a global `Store`. Outside the side panel the `useOptionalPanel` helper reports the panel as visible, so the reused Git and Agents views keep working.
- **Graph.** The GUI part has no access to the filesystem, so the commit history is read in the desktop app's main process: `graph/main.ts` implements the `openwibe.gitlog` Ipc contract with `execFile("git", [...])` (argument array, no shell) and the window calls it with `ctx.main(GitLog)`. `graph/lanes.ts` assigns each commit a lane so the drawn lines stay continuous between rows.

## Limitations

- OpenCode Desktop only: there is no server-side part, CLI or TUI integration.
- The GUI plugin API is experimental and may change between OpenCode releases; a host update can break the plugin.
- The badges on the native session tabs are a DOM integration over host markup that is not a public API; they may stop appearing after an OpenCode Desktop update (the rest of the plugin keeps working).
- External behavior (where the slots actually render, how live server data looks) has to be checked manually in the app; the automated tests cover only the pure logic.
- The UI is available in English and Russian only.

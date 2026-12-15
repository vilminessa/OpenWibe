# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- GPL-3.0-only licensing (`LICENSE`, the `license` field and a README section).
- Commit **Graph** tab in the widget and the side panel: lane-drawn history with a switch between all branches and the current branch, ref badges, author, relative time and paged loading. The history is read from git in the desktop app's main process through a typed Ipc contract (no server part, no shell).
- Per-directory `+add −del` totals in the git file tree (files keep their status marker and line counts).
- Global running-subagent overview in the Agents tab: the server-wide total, then collapsible project and worktree sections (one worktree is shown inline under its project), deduplicating a job listed under several root sessions.
- Stats summary in the Agents tab: running agents and shells, total tokens (with a per-kind breakdown), cost in USD and the longest running time, plus elapsed time per agent and shell row; the clock ticks once per second only while the view is visible.
- Live refresh of the git tab and its tree on server file and VCS events (`file.edited`, `filesystem.changed`, `vcs.branch.updated`, `worktree.updated`) with a manual refresh button; only affected directories are invalidated.
- Running-subagent badges on the native session tabs (DOM integration with `MutationObserver`, no polling), with a title-based fallback when the tab key is unknown.
- Animated `+add −del` counters in the git tree: the new value blinks in while the old one fades out upward; directories show aggregated totals.
- Worktree labels on every subagent row in the Agents tab, with on-demand session syncing for unknown child sessions.
- Floating OpenWibe widget in the bottom-left corner of the main window: draggable, resizable, collapsible card with the Agents, Git and Graph views, a launcher pill when closed, and globally stored position, size, open state and active tab.
- Magnetic snapping of the widget to the left or right window edge while dragging, with a viewport-relative magnet radius, velocity-aware throwing toward an edge, a springy landing and a jelly squash on the snapped window (disabled under reduced motion), and the snapped edge stored with the widget state.
- `Toggle the OpenWibe widget` command; the titlebar pill now shows the subagent count for every open session (including zero) and toggles the widget.
- Tree view with nested guide lines, fixed columns (chevron, type icon, name, change marker) and a line-colored diff view.
- Bounded retries for VCS syncs, a shared worktree cache keyed by server and project, and a retry action for git status errors.
- Push state in the commit graph: commits reachable from a remote are filled dots and local-only ones rings, with per-branch ahead/behind counters, a remote selector, a freshness line with an explicit Fetch, and a local-only filter. The main process compares against remote-tracking refs (network only on Fetch), and the legend appears only in a mixed graph.
- Git tab tree refresh after agent steps: the view follows the `session.step.ended` file list (the server publishes no per-file watcher events), filtered to the shown worktree, and a newly appearing change marker animates in unless reduced motion is on.
- Git tree auto-refresh settings: a switch to turn the periodic refresh off and a 1/3/5/10-second interval picker, stored with the widget settings; step events and the manual refresh keep working when it is off.

### Changed

- The side panel remains available as an alternative entry point next to the widget.
- The GUI targets the host's Solid 1.x runtime (`createStore` from `solid-js/store`, single-argument effects, `Index` for index-keyed rows).
- Tab titles are no longer repeated inside the tab content, and the git diff detail can be closed with its button or by clicking the selected file again.
- Performance and adaptivity pass from the audit: hidden views stop aggregating, one shared one-second clock per Agents view, O(S) session totals, a rAF-throttled widget resize observer, and layout fixes for the 280px widget (wrapping header, ellipsized rows and branches, capped tree gutter, clamped height).

## [0.1.0] - 2026-12-13

### Added

- Running-subagent counter across the whole project, shown in the session header, the titlebar, and the end of the side panel's tab strip; it follows the server's synced session and job data without polling.
- OpenWibe side panel with an **Agents** tab (project worktrees and their branches, running subagents grouped by worktree, click to open the subagent's session) and a **Git** tab (worktree selector, lazy file tree with VCS statuses and totals, per-file diff).
- Panel launchers in the panel's "+" menu and the `open-panel` command in the command palette.
- Shared worktree list cache (30 seconds per project) between the panel's views.
- English and Russian UI strings.

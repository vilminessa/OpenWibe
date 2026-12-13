# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] - 2026-12-13

### Added

- Running-subagent counter across the whole project, shown in the session header, the titlebar, and the end of the side panel's tab strip; it follows the server's synced session and job data without polling.
- OpenWibe side panel with an **Agents** tab (project worktrees and their branches, running subagents grouped by worktree, click to open the subagent's session) and a **Git** tab (worktree selector, lazy file tree with VCS statuses and totals, per-file diff).
- Panel launchers in the panel's "+" menu and the `open-panel` command in the command palette.
- Shared worktree list cache (30 seconds per project) between the panel's views.
- English and Russian UI strings.

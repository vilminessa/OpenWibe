# OpenWibe

A GUI plugin for OpenCode Desktop (OpenCode V2): it shows how many subagents are running across the project and adds a floating widget and a side panel with agents, git and commit graph views.

OpenWibe is built against the experimental GUI plugin API (`@opencode/plugin/gui`).

## Features

- **Running-subagent counter** in the session header, at the end of the side panel's tab strip, and in the titlebar pill (the pill toggles the widget).
- **Subagent badges on the native session tabs** (a DOM integration, since the host has no tab-label API).
- **Floating widget** in the bottom-left corner: draggable, resizable, magnetic edge snapping, with Agents / Git / Graph views and a launcher pill.
- **Side panel** (`wibe`) with the same three tabs as an alternative entry point.
- **Agents** overview: the server-wide running total, collapsible projects and worktrees, click to open a subagent's session, and a stats strip with running shells, tokens, cost and elapsed time.
- **Git** view: worktree selector, lazy file tree with VCS markers and `+add −del` totals, diff detail, live refresh on server events.
- **Graph** view: lane-drawn commit history with an all/current branch switch.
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

The build outputs a single CommonJS GUI bundle, `dist/gui-experimental.cjs`, exposed as the `openwibe/gui-experimental` export.

## Documentation

The project knowledge base lives in [`docs/`](docs/OpenWibe.md) as an Obsidian vault: architecture, features, engineering notes, decisions (ADR) and a reference. Open the `docs` folder as a vault in Obsidian, or just read the Markdown. `CHANGELOG.md` tracks releases.

## Limitations

- OpenCode Desktop only: there is no server-side part, CLI or TUI integration.
- The GUI plugin API is experimental and may change between OpenCode releases; a host update can break the plugin.
- The badges on the native session tabs are a DOM integration over host markup that is not a public API; they may stop appearing after an OpenCode Desktop update (the rest of the plugin keeps working).
- External behavior has to be checked manually in the app; the automated tests cover only the pure logic.
- The UI is available in English and Russian only.

## Releases

Releases are cut from tags by CI: a `v*` tag (for example `v0.2.0`) publishes a stable GitHub Release, a `b*` tag (for example `b0.2.0`) publishes a pre-release. The attached `openwibe-<tag>.zip` contains `package.json` (stamped with the tag version), `README.md`, `LICENSE`, `CHANGELOG.md` and the built `dist/` GUI bundle.

## License

OpenWibe is free software released under the [GNU General Public License v3.0](LICENSE) (GPL-3.0-only). You may redistribute it and/or modify it under the terms of the GPL as published by the Free Software Foundation, version 3.

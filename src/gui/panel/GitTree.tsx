import type { FileSystemEntry } from "@opencode/client/promise"
import type { FileNode, MountedSession, SessionScreen } from "@opencode/plugin/gui"
import { createKeyed, usePlugin } from "@opencode/plugin/gui"
import type { Element } from "solid-js"
import { createMemo, createStore, For, onCleanup, Show } from "solid-js"
import type { FileChange } from "../git"
import { normalizePath } from "../worktrees"
import { entryName, entryPath, entryRelative, errorMessage, matchChange, statusLetter } from "./rows"

/** What the tree needs: the routed session and its screen, the shown worktree and the change markers by path. */
export interface GitTreeProps {
  session: MountedSession
  screen: SessionScreen
  directory: string
  changes: ReadonlyMap<string, FileChange>
  selected: string | undefined
  onSelect: (path: string) => void
  visible: boolean
}

/**
 * The file tree of one worktree. The routed session's own directory uses the screen's lazy workspace tree; any other
 * worktree lists directories over the client, one expanded directory at a time. Change markers come from the VCS
 * status map, matched by path.
 */
export function GitTree(props: GitTreeProps): Element {
  const workspace = () => normalizePath(props.directory) === normalizePath(props.session.directory)
  return (
    <Show
      when={workspace()}
      fallback={
        <ApiTree
          directory={props.directory}
          changes={props.changes}
          selected={props.selected}
          onSelect={props.onSelect}
          visible={props.visible}
        />
      }
    >
      <WorkspaceTree
        screen={props.screen}
        directory={props.directory}
        changes={props.changes}
        selected={props.selected}
        onSelect={props.onSelect}
        visible={props.visible}
      />
    </Show>
  )
}

type WorkspaceTreeApi = SessionScreen["file"]["tree"]
type TreeProps = Omit<GitTreeProps, "session" | "screen">

function changeColor(change: FileChange | undefined): string | undefined {
  if (change === undefined) return undefined
  if (change.status === "added") return "#2e9e5b"
  if (change.status === "deleted") return "#d05050"
  return "#c98a00"
}

function WorkspaceTree(
  props: TreeProps & {
    screen: SessionScreen
  },
): Element {
  const tree = () => props.screen.file.tree
  createKeyed(
    () => (props.visible ? normalizePath(props.directory) : undefined),
    () => {
      void tree().sync("").catch(() => undefined)
    },
  )
  return (
    <ul style="list-style:none;margin:0;padding:0">
      <For each={tree().list("")}>
        {(node) => (
          <WorkspaceNode
            node={node}
            depth={0}
            tree={tree()}
            changes={props.changes}
            selected={props.selected}
            onSelect={props.onSelect}
          />
        )}
      </For>
    </ul>
  )
}

function WorkspaceNode(props: {
  node: FileNode
  depth: number
  tree: WorkspaceTreeApi
  changes: ReadonlyMap<string, FileChange>
  selected: string | undefined
  onSelect: (path: string) => void
}): Element {
  const state = () => props.tree.state(props.node.path)
  const expanded = () => state()?.expanded === true
  const toggle = () => {
    if (expanded()) props.tree.collapse(props.node.path)
    else props.tree.expand(props.node.path)
  }
  const change = () => matchChange(props.changes, props.node.path)
  return (
    <li>
      <TreeRow
        depth={props.depth}
        name={props.node.name}
        type={props.node.type}
        expanded={expanded()}
        active={props.selected === props.node.path}
        change={change()}
        onClick={props.node.type === "directory" ? toggle : () => props.onSelect(props.node.path)}
      />
      <Show when={props.node.type === "directory" && expanded()}>
        <Show when={state()?.loading === true}>
          <div style={`padding-left:${(props.depth + 1) * 0.9 + 0.6}em;opacity:0.6`}>…</div>
        </Show>
        <Show when={state()?.error}>
          {(error) => (
            <div style={`padding-left:${(props.depth + 1) * 0.9 + 0.6}em;color:#d05050;font-size:0.85em`}>{error()}</div>
          )}
        </Show>
        <For each={props.tree.list(props.node.path)}>
          {(child) => (
            <WorkspaceNode
              node={child}
              depth={props.depth + 1}
              tree={props.tree}
              changes={props.changes}
              selected={props.selected}
              onSelect={props.onSelect}
            />
          )}
        </For>
      </Show>
    </li>
  )
}

interface DirectoryState {
  entries?: readonly FileSystemEntry[]
  loading?: boolean
  error?: string
}

function ApiTree(props: TreeProps): Element {
  const ctx = usePlugin()
  const [cache, setCache] = createStore<Record<string, DirectoryState>>({})
  const [expanded, setExpanded] = createStore<Record<string, boolean>>({})
  const controller = new AbortController()
  onCleanup(() => controller.abort())

  const key = (path: string) => `${normalizePath(props.directory)}\n${path}`

  const load = (directory: string, path: string): void => {
    const cacheKey = `${normalizePath(directory)}\n${path}`
    if (cache[cacheKey]?.entries !== undefined || cache[cacheKey]?.loading === true) return
    setCache((state) => {
      state[cacheKey] = { loading: true, error: undefined }
    })
    void ctx.client.file
      .list({ location: { directory }, path: path === "" ? undefined : path }, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return
        setCache((state) => {
          state[cacheKey] = { entries: result.data, loading: false }
        })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setCache((state) => {
          state[cacheKey] = { loading: false, error: errorMessage(error) }
        })
      })
  }

  createKeyed(
    () => (props.visible ? props.directory : undefined),
    (directory) => {
      load(directory, "")
    },
    { equals: (previous, next) => normalizePath(previous) === normalizePath(next) },
  )

  interface Row {
    path: string
    name: string
    type: "file" | "directory"
    depth: number
  }

  const rows = createMemo<Row[]>(() => {
    const result: Row[] = []
    const visit = (path: string, depth: number): void => {
      const entries = cache[key(path)]?.entries
      if (entries === undefined) return
      for (const entry of entries) {
        const full = entryPath(path, entryRelative(props.directory, entry.path))
        result.push({ path: full, name: entryName(full), type: entry.type, depth })
        if (entry.type === "directory" && expanded[key(full)] === true) visit(full, depth + 1)
      }
    }
    visit("", 0)
    return result
  })

  const toggle = (path: string): void => {
    const cacheKey = key(path)
    if (expanded[cacheKey] === true) {
      setExpanded((state) => {
        state[cacheKey] = false
      })
      return
    }
    setExpanded((state) => {
      state[cacheKey] = true
    })
    load(props.directory, path)
  }

  const root = () => cache[key("")]
  return (
    <div>
      <For each={rows()}>
        {(row) => {
          const state = () => cache[key(row.path)]
          return (
            <TreeRow
              depth={row.depth}
              name={row.name}
              type={row.type}
              expanded={row.type === "directory" ? expanded[key(row.path)] === true : undefined}
              active={props.selected === row.path}
              change={matchChange(props.changes, row.path)}
              detail={state()?.loading === true ? "…" : state()?.error}
              onClick={row.type === "directory" ? () => toggle(row.path) : () => props.onSelect(row.path)}
            />
          )
        }}
      </For>
      <Show when={root()?.loading === true}>
        <div style="padding:0.2em 0.6em;opacity:0.6">…</div>
      </Show>
      <Show when={root()?.error}>
        {(error) => <p style="margin:0.2em 0.6em;color:#d05050;font-size:0.85em">{error()}</p>}
      </Show>
    </div>
  )
}

function TreeRow(props: {
  depth: number
  name: string
  type: "file" | "directory"
  expanded?: boolean
  active?: boolean
  change?: FileChange
  detail?: string
  onClick: () => void
}): Element {
  const color = () => changeColor(props.change)
  return (
    <button
      type="button"
      onClick={() => props.onClick()}
      title={props.detail}
      style={`display:flex;align-items:center;gap:0.4em;width:100%;padding:0.15em 0.4em 0.15em ${
        0.4 + props.depth * 0.9
      }em;border:0;border-radius:4px;background:${
        props.active === true ? "rgba(127,127,127,0.18)" : "transparent"
      };color:inherit;font:inherit;text-align:left;cursor:pointer`}
    >
      <span style="opacity:0.6;width:1em;flex:none">
        {props.type === "directory" ? (props.expanded === true ? "▾" : "▸") : "·"}
      </span>
      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{props.name}</span>
      <Show when={props.detail}>
        <span style="opacity:0.55;font-size:0.85em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
          {props.detail}
        </span>
      </Show>
      <Show when={props.change}>
        {(change) => (
          <span style={`margin-left:auto;flex:none;color:${color()};font-size:0.8em`}>
            {statusLetter(change().status)}
            <Show when={change().additions > 0}> +{change().additions}</Show>
            <Show when={change().deletions > 0}> −{change().deletions}</Show>
          </span>
        )}
      </Show>
    </button>
  )
}

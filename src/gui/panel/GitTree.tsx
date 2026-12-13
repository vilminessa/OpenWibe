import type { FileSystemEntry } from "@opencode/client/promise"
import type { FileNode, MountedSession, SessionScreen } from "@opencode/plugin/gui"
import { createKeyed, usePlugin } from "@opencode/plugin/gui"
import type { Element } from "solid-js"
import { createMemo, createStore, For, onCleanup, Show } from "solid-js"
import type { FileChange } from "../git"
import { normalizePath } from "../worktrees"
import {
  entryName,
  entryPath,
  entryRelative,
  errorMessage,
  matchChange,
  statusLetter,
  treeCells,
  treeChildGuides,
} from "./rows"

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
  const ctx = usePlugin()
  const tree = () => props.screen.file.tree
  createKeyed(
    () => (props.visible ? normalizePath(props.directory) : undefined),
    () => {
      void tree().sync("").catch(() => undefined)
    },
  )
  const list = () => tree().list("")
  const root = () => tree().state("")
  const retry = () => {
    void tree().sync("", { force: true }).catch(() => undefined)
  }
  return (
    <>
      <ul class="ow-tree">
        <For each={list()}>
          {(node, index) => (
            <WorkspaceNode
              node={node}
              guides={[]}
              last={index() === list().length - 1}
              tree={tree()}
              changes={props.changes}
              selected={props.selected}
              onSelect={props.onSelect}
            />
          )}
        </For>
      </ul>
      <Show when={root()?.loading === true}>
        <TreeServiceRow guides={[]} last={root()?.error === undefined} text="…" />
      </Show>
      <Show when={root()?.error}>
        {(error) => (
          <TreeServiceRow
            guides={[]}
            last
            text={`${error()} (${ctx.t("panel.retry")})`}
            error
            onClick={retry}
          />
        )}
      </Show>
    </>
  )
}

function WorkspaceNode(props: {
  node: FileNode
  guides: readonly boolean[]
  last: boolean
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
  const children = () => props.tree.list(props.node.path)
  const childGuides = () => treeChildGuides(props.guides, props.last)
  return (
    <li class="ow-tree-item">
      <TreeRow
        guides={props.guides}
        last={props.last}
        name={props.node.name}
        type={props.node.type}
        expanded={expanded()}
        active={props.selected === props.node.path}
        change={change()}
        onClick={props.node.type === "directory" ? toggle : () => props.onSelect(props.node.path)}
      />
      <Show when={props.node.type === "directory" && expanded()}>
        <Show when={state()?.loading === true}>
          <TreeServiceRow
            guides={childGuides()}
            last={state()?.error === undefined && children().length === 0}
            text="…"
          />
        </Show>
        <Show when={state()?.error}>
          {(error) => <TreeServiceRow guides={childGuides()} last={children().length === 0} text={error()} error />}
        </Show>
        <ul class="ow-tree">
          <For each={children()}>
            {(child, index) => (
              <WorkspaceNode
                node={child}
                guides={childGuides()}
                last={index() === children().length - 1}
                tree={props.tree}
                changes={props.changes}
                selected={props.selected}
                onSelect={props.onSelect}
              />
            )}
          </For>
        </ul>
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
    guides: readonly boolean[]
    last: boolean
  }

  const rows = createMemo<Row[]>(() => {
    const result: Row[] = []
    const visit = (path: string, guides: readonly boolean[]): void => {
      const entries = cache[key(path)]?.entries
      if (entries === undefined) return
      entries.forEach((entry, index) => {
        const last = index === entries.length - 1
        const full = entryPath(path, entryRelative(props.directory, entry.path))
        result.push({ path: full, name: entryName(full), type: entry.type, guides, last })
        if (entry.type === "directory" && expanded[key(full)] === true) visit(full, treeChildGuides(guides, last))
      })
    }
    visit("", [])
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
    <div class="ow-tree">
      <For each={rows()} keyed={false}>
        {(row) => {
          const state = () => cache[key(row().path)]
          return (
            <TreeRow
              guides={row().guides}
              last={row().last}
              name={row().name}
              type={row().type}
              expanded={row().type === "directory" ? expanded[key(row().path)] === true : undefined}
              active={props.selected === row().path}
              change={matchChange(props.changes, row().path)}
              detail={state()?.loading === true ? "…" : state()?.error}
              detailError={state()?.loading !== true && state()?.error !== undefined}
              onClick={() => {
                const current = row()
                if (current.type === "directory") toggle(current.path)
                else props.onSelect(current.path)
              }}
            />
          )
        }}
      </For>
      <Show when={root()?.loading === true}>
        <TreeServiceRow guides={[]} last={false} text="…" />
      </Show>
      <Show when={root()?.error}>
        {(error) => <TreeServiceRow guides={[]} last={true} text={error()} error />}
      </Show>
    </div>
  )
}

/** The gutter of one row: ancestor guides and the row's own elbow, drawn as fixed-width cells. */
function TreeGutter(props: { guides: readonly boolean[]; last: boolean }): Element {
  return (
    <span class="ow-tree-gutter" aria-hidden="true">
      {treeCells(props.guides, props.last).map((cell) => (
        <span class={`ow-tree-cell ow-tree-cell-${cell}`} />
      ))}
    </span>
  )
}

/** A loading or error line under a directory, on the same gutter as the rows around it. With `onClick` it is a retry button. */
export function TreeServiceRow(props: {
  guides: readonly boolean[]
  last: boolean
  text: string
  error?: boolean
  onClick?: () => void
}): Element {
  const row = () =>
    props.error === true ? "ow-tree-row ow-tree-row-service ow-tree-error" : "ow-tree-row ow-tree-row-service"
  const text = () => (
    <span class="ow-tree-service-text" title={props.text}>
      {props.text}
    </span>
  )
  return (
    <Show
      when={props.onClick !== undefined}
      fallback={
        <div class={row()}>
          <TreeGutter guides={props.guides} last={props.last} />
          {text()}
        </div>
      }
    >
      <button type="button" class={row()} style="cursor:pointer" onClick={() => props.onClick?.()}>
        <TreeGutter guides={props.guides} last={props.last} />
        {text()}
      </button>
    </Show>
  )
}

function TreeRow(props: {
  guides: readonly boolean[]
  last: boolean
  name: string
  type: "file" | "directory"
  expanded?: boolean
  active?: boolean
  change?: FileChange
  detail?: string
  detailError?: boolean
  onClick: () => void
}): Element {
  const color = () => changeColor(props.change)
  return (
    <button
      type="button"
      class="ow-tree-row"
      data-active={props.active === true ? "true" : undefined}
      data-muted={props.type === "file" && props.change === undefined ? "true" : undefined}
      onClick={() => props.onClick()}
      title={props.detail}
    >
      <TreeGutter guides={props.guides} last={props.last} />
      <span class="ow-tree-chevron" aria-hidden="true">
        {props.type === "directory" ? (props.expanded === true ? "▾" : "▸") : ""}
      </span>
      <span class="ow-tree-icon" aria-hidden="true">
        {props.type === "directory" ? "▣" : "▢"}
      </span>
      <span class={props.type === "directory" ? "ow-tree-name ow-tree-name-dir" : "ow-tree-name ow-tree-name-file"}>
        {props.name}
      </span>
      <Show when={props.detail}>
        <span class={props.detailError === true ? "ow-tree-detail ow-tree-detail-error" : "ow-tree-detail"}>
          {props.detail}
        </span>
      </Show>
      <span class="ow-tree-change" style={`color:${color() ?? "inherit"}`}>
        <Show when={props.change}>
          {(change) => (
            <>
              <span class="ow-tree-change-letter">{statusLetter(change().status)}</span>
              <span class="ow-tree-change-count">{change().additions > 0 ? `+${change().additions}` : ""}</span>
              <span class="ow-tree-change-count">{change().deletions > 0 ? `−${change().deletions}` : ""}</span>
            </>
          )}
        </Show>
      </span>
    </button>
  )
}

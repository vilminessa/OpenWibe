import type { FileSystemEntry } from "@opencode/client/promise"
import type { MountedSession } from "@opencode/plugin/gui"
import { createKeyed, usePlugin } from "@opencode/plugin/gui"
import type { JSX } from "solid-js"
import { createEffect, createMemo, Index, on, onCleanup, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { t } from "../copy"
import { Leader } from "../components/Leader"
import type { FileChange } from "../git"
import { normalizePath } from "../worktrees"
import { AnimatedChange } from "./AnimatedChange"
import type { ChangeTotals } from "./rows"
import {
  cacheKeysForFile,
  directoryTotals,
  entryName,
  entryPath,
  entryRelative,
  errorMessage,
  fileInDirectory,
  matchChange,
  resolvePath,
  statusLetter,
  treeCells,
  treeChildGuides,
  treeEntryPath,
} from "./rows"

/** A file change the server reported: the path, and the directory a relative path is taken from. */
export interface FileEvent {
  file: string
  directory?: string
}

/**
 * Subscribes to the server's file-change events and returns the unsubscribe. The client's generated event union
 * names `filesystem.changed`, and older payloads used `file.edited` with the same `data.file`, so one listener
 * filters both by name and reads the shared payload. Server 2.5.1 publishes neither for ordinary file edits
 * (upstream still has a TODO in its edit and write tools), so this starts yielding once the server sends them;
 * the git tab follows step events meanwhile.
 */
export function subscribeFileEvents(session: MountedSession, handler: (event: FileEvent) => void): () => void {
  return session.server.data.listen((event) => {
    const name: string = event.name
    if (name !== "file.edited" && name !== "filesystem.changed") return
    const data = event.details.data
    if (!("file" in data)) return
    handler({ file: data.file, directory: event.details.location?.directory })
  })
}

/** What the tree needs: the session's server, the shown worktree, its change markers by path, and the selected file. */
export interface GitTreeProps {
  session: MountedSession
  directory: string
  changes: ReadonlyMap<string, FileChange>
  selected: string | undefined
  onSelect: (path: string) => void
  visible: boolean
  /** Bumped by the view's refresh: every cached listing is read again. */
  refresh: number
}

/**
 * The file tree of one worktree, listed over the client one expanded directory at a time. Change markers come from
 * the VCS status map, matched by path.
 */
export function GitTree(props: GitTreeProps): JSX.Element {
  return (
    <ApiTree
      session={props.session}
      directory={props.directory}
      changes={props.changes}
      selected={props.selected}
      onSelect={props.onSelect}
      visible={props.visible}
      refresh={props.refresh}
    />
  )
}

/** The host's state colors per file status, with the panel's own fallbacks for an older host. */
export const STATUS_COLOR: Record<FileChange["status"], string> = {
  added: "var(--v2-state-fg-success, #2e9e5b)",
  modified: "var(--v2-state-fg-warning, #c98a00)",
  deleted: "var(--v2-state-fg-danger, #d05050)",
}

function changeColor(change: FileChange | undefined): string | undefined {
  if (change === undefined) return undefined
  return STATUS_COLOR[change.status]
}

interface DirectoryState {
  entries?: readonly FileSystemEntry[]
  loading?: boolean
  error?: string
}

function ApiTree(props: GitTreeProps): JSX.Element {
  const ctx = usePlugin()
  const [cache, setCache] = createStore<Record<string, DirectoryState>>({})
  const [expanded, setExpanded] = createStore<Record<string, boolean>>({})
  const controller = new AbortController()
  onCleanup(() => controller.abort())

  const key = (path: string) => `${normalizePath(props.directory)}\n${path}`

  /** The path of an entry listed under `base`, relative to the shown worktree and trimmed of trailing separators. */
  const entryKey = (base: string, path: string): string =>
    treeEntryPath(entryPath(base, entryRelative(props.directory, path)))

  /** Lists a directory, or re-lists it with `refresh` while its old entries stay visible until the reply. */
  const load = (path: string, refresh = false): void => {
    const directory = props.directory
    const cacheKey = key(path)
    if (cache[cacheKey]?.loading === true) return
    if (cache[cacheKey]?.entries !== undefined && !refresh) return
    setCache(cacheKey, { loading: true, error: undefined })
    void ctx.client.file
      .list({ location: { directory }, path: path === "" ? undefined : path }, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return
        setCache(cacheKey, { entries: result.data, loading: false })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setCache(cacheKey, { loading: false, error: errorMessage(error) })
      })
  }

  createKeyed(
    () => (props.visible ? props.directory : undefined),
    () => {
      load("")
    },
    { equals: (previous, next) => normalizePath(previous) === normalizePath(next) },
  )

  // File changes invalidate the listings that can contain them: the file's directory and its cached ancestors.
  // Loaded directories are re-listed at once; collapsed ones are dropped and load again when expanded.
  const pending = new Map<string, FileEvent>()
  let pendingTimer: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => {
    if (pendingTimer !== undefined) clearTimeout(pendingTimer)
    pending.clear()
  })

  /** Re-lists cached directories: shown ones at once, folded ones when they are expanded again. */
  const reload = (paths: readonly string[]): void => {
    for (const path of paths) {
      const cacheKey = key(path)
      if (cache[cacheKey]?.entries === undefined) continue
      if (path === "" || expanded[cacheKey] === true) {
        if (props.visible) load(path, true)
      } else {
        setCache(cacheKey, { entries: undefined, loading: false, error: undefined })
      }
    }
  }

  const invalidate = (event: FileEvent): void => {
    const root = props.directory
    if (root === "") return
    const base = event.directory !== undefined && event.directory !== "" ? event.directory : root
    // Resolve `.` and `..` before keying: a `../gui/a.ts` listed from src is a change in gui, not in src.
    const full = resolvePath(entryPath(base, event.file))
    if (!fileInDirectory(root, full)) return
    const relative = treeEntryPath(entryRelative(root, full))
    const prefix = `${normalizePath(root)}\n`
    const keys = Object.keys(cache)
      .filter((entry) => entry.startsWith(prefix))
      .map((entry) => entry.slice(prefix.length))
    reload(cacheKeysForFile(keys, relative))
  }

  // The view's refresh re-reads every cached listing of the shown worktree, not only the root.
  createEffect(
    on(
      () => props.refresh,
      () => {
        if (!props.visible) return
        const prefix = `${normalizePath(props.directory)}\n`
        reload(
          Object.keys(cache)
            .filter((entry) => entry.startsWith(prefix))
            .map((entry) => entry.slice(prefix.length)),
        )
      },
      { defer: true },
    ),
  )

  onCleanup(
    subscribeFileEvents(props.session, (event) => {
      pending.set(`${normalizePath(event.directory ?? "")}\n${normalizePath(event.file)}`, event)
      if (pendingTimer !== undefined) clearTimeout(pendingTimer)
      pendingTimer = setTimeout(() => {
        pendingTimer = undefined
        const events = [...pending.values()]
        pending.clear()
        for (const edit of events) invalidate(edit)
      }, 300)
    }),
  )

  interface Row {
    path: string
    name: string
    type: "file" | "directory"
    guides: readonly boolean[]
    last: boolean
  }

  /** Line totals per directory, looked up by a row's normalized path. */
  const totals = createMemo(() => directoryTotals(props.changes))

  const rows = createMemo<Row[]>(() => {
    const result: Row[] = []
    const visit = (path: string, guides: readonly boolean[]): void => {
      const entries = cache[key(path)]?.entries
      if (entries === undefined) return
      entries.forEach((entry, index) => {
        const last = index === entries.length - 1
        const full = entryKey(path, entry.path)
        if (full === "") return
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
      setExpanded(cacheKey, false)
      return
    }
    setExpanded(cacheKey, true)
    load(path)
  }

  const root = () => cache[key("")]
  return (
    <div class="ow-tree">
      <Index each={rows()}>
        {(row) => {
          const state = () => cache[key(row().path)]
          return (
            <TreeRow
              identity={row().path}
              guides={row().guides}
              last={row().last}
              name={row().name}
              type={row().type}
              expanded={row().type === "directory" ? expanded[key(row().path)] === true : undefined}
              active={props.selected === row().path}
              change={matchChange(props.changes, row().path)}
              totals={row().type === "directory" ? totals().get(normalizePath(row().path)) : undefined}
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
      </Index>
      <Show when={root()?.loading === true}>
        <TreeServiceRow guides={[]} last={root()?.error === undefined} text="…" />
      </Show>
      <Show when={root()?.error}>
        {(error) => (
          <TreeServiceRow
            guides={[]}
            last
            text={`${error()} (${t("panel.retry")})`}
            error
            onClick={() => load("")}
          />
        )}
      </Show>
    </div>
  )
}

/** The gutter of one row: ancestor guides and the row's own elbow, drawn as fixed-width cells. */
function TreeGutter(props: { guides: readonly boolean[]; last: boolean }): JSX.Element {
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
}): JSX.Element {
  const ctx = usePlugin()
  const row = () =>
    props.error === true ? "ow-tree-row ow-tree-row-service ow-tree-error" : "ow-tree-row ow-tree-row-service"
  const text = () => (
    <span class="ow-tree-service-text" title={props.text}>
      <Show when={props.error === true}>
        <span aria-hidden="true" style="display:inline-flex;vertical-align:middle;margin-right:0.25em">
          <ctx.ui.Icon name="circle-exclamation" size="small" />
        </span>
      </Show>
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
  identity: string
  guides: readonly boolean[]
  last: boolean
  name: string
  type: "file" | "directory"
  expanded?: boolean
  active?: boolean
  change?: FileChange
  totals?: ChangeTotals
  detail?: string
  detailError?: boolean
  onClick: () => void
}): JSX.Element {
  const ctx = usePlugin()
  const color = () => changeColor(props.change)
  /** The directory totals worth showing: nothing for a directory with only zero counts. */
  const totals = (): ChangeTotals | undefined => {
    const value = props.totals
    if (value === undefined || (value.additions === 0 && value.deletions === 0)) return undefined
    return value
  }
  /** Whether the row's change column has anything to show: a status, or a directory's line totals. */
  const hasChange = (): boolean => props.change !== undefined || totals() !== undefined
  /** Whether the row has anything in its right column, so the leader only fills a gap that exists. */
  const right = (): boolean => Boolean(props.detail) || hasChange()
  return (
    <button
      type="button"
      class="ow-tree-row"
      data-active={props.active === true ? "true" : undefined}
      data-muted={props.type === "file" && props.change === undefined ? "true" : undefined}
      aria-expanded={props.type === "directory" ? props.expanded === true : undefined}
      onClick={() => props.onClick()}
      title={props.identity}
    >
      <TreeGutter guides={props.guides} last={props.last} />
      <span class="ow-tree-chevron" aria-hidden="true">
        <Show when={props.type === "directory"}>
          <ctx.ui.Icon name={props.expanded === true ? "chevron-down" : "chevron-right"} size="small" />
        </Show>
      </span>
      <span class="ow-tree-icon" aria-hidden="true">
        <ctx.ui.Icon name={props.type === "directory" ? "folder" : "file-document"} size="small" />
      </span>
      <span class={props.type === "directory" ? "ow-tree-name ow-tree-name-dir" : "ow-tree-name ow-tree-name-file"}>
        {props.name}
      </span>
      <Show when={right()}>
        <Leader />
      </Show>
      <Show when={props.detail}>
        <span class={props.detailError === true ? "ow-tree-detail ow-tree-detail-error" : "ow-tree-detail"}>
          <Show when={props.detailError === true}>
            <span aria-hidden="true" style="display:inline-flex;vertical-align:middle;margin-right:0.25em">
              <ctx.ui.Icon name="circle-exclamation" size="small" />
            </span>
          </Show>
          {props.detail}
        </span>
      </Show>
      <Show when={hasChange()}>
        <span class="ow-tree-change" style={`color:${color() ?? "inherit"}`}>
          <Show when={props.change}>
            {(change) => (
              <>
                <span class="ow-tree-change-letter">{statusLetter(change().status)}</span>
                <AnimatedChange
                  value={change().additions}
                  identity={props.identity}
                  prefix="+"
                  class="ow-tree-change-count ow-tree-change-add"
                />
                <AnimatedChange
                  value={change().deletions}
                  identity={props.identity}
                  prefix="−"
                  class="ow-tree-change-count ow-tree-change-del"
                />
              </>
            )}
          </Show>
          <Show when={totals()}>
            {(value) => (
              <span class="ow-tree-change-total">
                <AnimatedChange
                  value={value().additions}
                  identity={props.identity}
                  prefix="+"
                  class="ow-tree-change-count ow-tree-change-add"
                />
                <AnimatedChange
                  value={value().deletions}
                  identity={props.identity}
                  prefix="−"
                  class="ow-tree-change-count ow-tree-change-del"
                />
              </span>
            )}
          </Show>
        </span>
      </Show>
    </button>
  )
}

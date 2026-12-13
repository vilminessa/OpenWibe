import type { Context, MountedSession } from "@opencode/plugin/gui"
import { createLatest } from "@opencode/plugin/gui"
import type { Accessor } from "solid-js"
import { createMemo, createSignal } from "solid-js"
import { projectSource } from "../project"
import { collectWorktrees } from "../worktrees"
import { mergeWorktrees } from "./rows"
import { useOptionalPanel } from "./use-panel"

/** What a worktree list entry needs here: its directory. */
interface WorktreeEntry {
  directory: string
}

interface WorktreeListEntry {
  promise?: Promise<readonly WorktreeEntry[]>
  data?: readonly WorktreeEntry[]
  /** When `data` was listed, for the cache's lifetime. */
  at: number
}

/** How long a listed worktree set is reused before the server is asked again. */
const WORKTREE_CACHE_MS = 30_000

// One list per server and project, shared by every read: a cached list is reused for a while, and a request
// already in flight is joined instead of repeated. Project ids are only unique within a server, so the key
// includes the server's.
const worktreeLists = new Map<string, WorktreeListEntry>()

/** The shared cache key of one project on one server. */
function worktreeKey(serverID: string, projectID: string): string {
  return `${serverID}\n${projectID}`
}

/** The project id inside a `worktreeKey`. */
function projectOf(key: string): string {
  return key.slice(key.indexOf("\n") + 1)
}

/** Drops a project's cached worktree list, so the next read asks the server again. An in-flight request is kept. */
function invalidateWorktrees(serverID: string, projectID: string): void {
  const key = worktreeKey(serverID, projectID)
  // Dropping an entry whose request is still running would start a second request for the same list.
  if (worktreeLists.get(key)?.promise !== undefined) return
  worktreeLists.delete(key)
}

function listWorktrees(ctx: Context, key: string): Promise<readonly WorktreeEntry[]> {
  const now = Date.now()
  // Drop expired lists so the cache does not keep every project ever shown.
  for (const [entryKey, entry] of worktreeLists) {
    if (entry.promise === undefined && now - entry.at >= WORKTREE_CACHE_MS) worktreeLists.delete(entryKey)
  }
  const cached = worktreeLists.get(key)
  if (cached?.promise !== undefined) return cached.promise
  if (cached?.data !== undefined) return Promise.resolve(cached.data)
  const entry: WorktreeListEntry = { at: now }
  worktreeLists.set(key, entry)
  entry.promise = ctx.client.worktree.list({ projectID: projectOf(key) }).then(
    (data) => {
      entry.promise = undefined
      entry.data = data
      entry.at = Date.now()
      return data
    },
    (error: unknown) => {
      if (worktreeLists.get(key) === entry) worktreeLists.delete(key)
      throw error
    },
  )
  return entry.promise
}

/**
 * The project's worktrees: the ones known from the project at once, completed by the server's list when it arrives.
 * The list is requested only while the panel is visible, and shared between the panel's views. A failed list keeps
 * the local ones and exposes the error instead of throwing. Call it in a component.
 */
export function useWorktrees(
  ctx: Context,
  session: MountedSession,
): {
  worktrees: Accessor<string[]>
  loading: Accessor<boolean>
  error: Accessor<unknown>
  /** Drops the cached list and asks for it again. */
  refresh: () => void
} {
  const panel = useOptionalPanel()
  const [generation, setGeneration] = createSignal(0)
  const listed = createLatest(
    () => {
      if (!(panel?.visible() ?? true)) return undefined
      const projectID = session.project?.id
      return projectID === undefined
        ? undefined
        : { key: worktreeKey(session.server.id, projectID), generation: generation() }
    },
    (query) => listWorktrees(ctx, query.key),
  )
  const worktrees = createMemo(() =>
    mergeWorktrees(
      collectWorktrees(projectSource(session)),
      (listed.latest ?? []).map((entry) => entry.directory),
    ),
  )
  const refresh = (): void => {
    const projectID = session.project?.id
    if (projectID !== undefined) invalidateWorktrees(session.server.id, projectID)
    setGeneration((value) => value + 1)
  }
  return { worktrees, loading: () => listed.loading, error: () => listed.error, refresh }
}

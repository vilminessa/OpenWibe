import type { Context, MountedSession } from "@opencode/plugin/gui"
import { createLatest, usePanel } from "@opencode/plugin/gui"
import type { Accessor } from "solid-js"
import { createMemo } from "solid-js"
import { projectSource } from "../project"
import { collectWorktrees } from "../worktrees"
import { mergeWorktrees } from "./rows"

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

// One request per project: the agents and git tabs are often mounted together and would ask for the same list.
const worktreeLists = new Map<string, WorktreeListEntry>()

function listWorktrees(ctx: Context, projectID: string): Promise<readonly WorktreeEntry[]> {
  const cached = worktreeLists.get(projectID)
  if (cached?.promise !== undefined) return cached.promise
  if (cached?.data !== undefined && Date.now() - cached.at < WORKTREE_CACHE_MS) return Promise.resolve(cached.data)
  const entry: WorktreeListEntry = { at: Date.now() }
  worktreeLists.set(projectID, entry)
  entry.promise = ctx.client.worktree.list({ projectID }).then(
    (data) => {
      entry.promise = undefined
      entry.data = data
      entry.at = Date.now()
      return data
    },
    (error: unknown) => {
      if (worktreeLists.get(projectID) === entry) worktreeLists.delete(projectID)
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
} {
  const panel = usePanel()
  const listed = createLatest(
    () => (panel.visible() ? session.project?.id : undefined),
    (projectID) => listWorktrees(ctx, projectID),
  )
  const worktrees = createMemo(() =>
    mergeWorktrees(
      collectWorktrees(projectSource(session)),
      (listed.latest ?? []).map((entry) => entry.directory),
    ),
  )
  return { worktrees, loading: () => listed.loading, error: () => listed.error }
}

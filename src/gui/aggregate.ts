import type { Data } from "@opencode/client/solid"
import { createKeyed } from "@opencode/plugin/gui"
import type { Context } from "solid-js"
import { createContext, createMemo, createSignal, onCleanup, untrack, useContext } from "solid-js"
import { readAgentTree } from "./agents/read"
import type { AgentTree } from "./agents/tree"
import { emptyAgentTree } from "./agents/tree"
import type { CountsData, GlobalCounts, ProjectCounts } from "./counts"
import { emptyGlobalCounts, emptyProjectCounts, OUTSIDE_WORKTREE, readGlobalCounts } from "./counts"
import type { ProjectScope } from "./project"
import { readShellStats } from "./stats/read"
import type { SessionTotals, StatsSession } from "./stats/session-totals"
import { sessionTotals, topSessions } from "./stats/session-totals"
import type { ShellActivity } from "./stats/shells"
import type { TokenLike } from "./stats/tokens"
import { addTokens, EMPTY_TOKENS } from "./stats/tokens"
import type { SubagentActivity } from "./subagents"
import { collectWorktrees, isPathInside, normalizePath } from "./worktrees"

/** The server-wide token usage and cost, every session's subtree summed once. */
export interface TokenStats {
  tokens: TokenLike
  cost: number
  sessions: number
}

/**
 * The server's derived state, computed once for every view of one `Data` generation: the running subagents of every
 * project, the token usage, the running shell commands, and the paths that map a directory to its project.
 */
export interface Aggregate {
  /** Every running subagent on the server, grouped by project and worktree. */
  global(): GlobalCounts
  /**
   * One project's counts, filtered from the global result: the project's own bucket when its id is known (or found
   * by its worktree or directory), and every project's merged counts when it cannot be told apart, as the unscoped
   * read did before.
   */
  project(scope: ProjectScope | undefined): ProjectCounts
  /**
   * One project's token usage, cost and the sessions they cover, or the whole server's when the scope cannot be told
   * apart. A scope with an id reads that project's bucket; without one, its worktree or directory is matched to a
   * project when the synced paths know it, as `project()` does.
   */
  usage(scope: ProjectScope | undefined): TokenStats
  /** The server-wide token usage, cost and the sessions they cover. */
  tokens(): TokenStats
  /** The agent forest of the server: primary sessions with their subagents, running counts included. */
  agents(): AgentTree
  /** The running shell commands of the server, oldest first. */
  shells(): ShellActivity[]
  /** The job store failed while the shells were read; `shells()` is empty then. */
  shellsError(): boolean
}

const EMPTY_TOKEN_STATS: TokenStats = { tokens: EMPTY_TOKENS, cost: 0, sessions: 0 }

interface Snapshot {
  global: GlobalCounts
  tokens: TokenStats
  usageByProject: Map<string, TokenStats>
  agents: AgentTree
  shells: ShellActivity[]
  shellsError: boolean
  projectByPath: Map<string, string>
}

const EMPTY_SNAPSHOT: Snapshot = {
  global: emptyGlobalCounts(),
  tokens: EMPTY_TOKEN_STATS,
  usageByProject: new Map(),
  agents: emptyAgentTree(),
  shells: [],
  shellsError: false,
  projectByPath: new Map(),
}

/** One root's summed usage added to a running total, without mutating either. */
function addUsage(total: TokenStats, entry: SessionTotals): TokenStats {
  return {
    tokens: addTokens(total.tokens, entry.tokens),
    cost: total.cost + entry.cost,
    sessions: total.sessions + entry.sessions,
  }
}

/**
 * The server's token usage and the usage of each project: every root's subtree is summed once by `sessionTotals`, then
 * filed under the project of its root session, so a child is never counted twice. A root whose project is unknown
 * files under the empty key, and the server total still covers it. A server that reports no usage yields zeros.
 */
function readUsage(sessions: readonly StatsSession[]): {
  total: TokenStats
  byProject: Map<string, TokenStats>
} {
  const totals = sessionTotals(sessions)
  const projectOf = new Map<string, string | undefined>()
  for (const session of sessions) projectOf.set(session.id, session.projectID)
  let total = EMPTY_TOKEN_STATS
  const byProject = new Map<string, TokenStats>()
  for (const rootID of topSessions(sessions)) {
    const entry = totals.get(rootID)
    if (entry === undefined) continue
    total = addUsage(total, entry)
    const projectID = projectOf.get(rootID) ?? OUTSIDE_WORKTREE
    byProject.set(projectID, addUsage(byProject.get(projectID) ?? EMPTY_TOKEN_STATS, entry))
  }
  return { total, byProject }
}

/** Every directory a project runs in, mapped to its id: from the synced project list and the root sessions. */
function projectPaths(data: Data, sessions: ReturnType<Data["session"]["list"]>): Map<string, string> {
  const paths = new Map<string, string>()
  try {
    for (const project of data.project?.list?.() ?? []) {
      const directories = collectWorktrees({ ...project, worktree: project.canonical })
      for (const directory of directories) paths.set(normalizePath(directory), project.id)
    }
  } catch {
    // A project store that throws still leaves the sessions below as a fallback.
  }
  for (const session of sessions) {
    if (session.parentID !== undefined || session.projectID === undefined) continue
    const directory = session.location?.directory
    if (directory === undefined || directory === "") continue
    const key = normalizePath(directory)
    if (!paths.has(key)) paths.set(key, session.projectID)
  }
  return paths
}

/** One generation's snapshot: each store is read once, and a failing read degrades to its empty value. */
function readSnapshot(data: Data): Snapshot {
  // The stat reads share one session list; the counts and the agent tree share one read of the job store.
  const sessions = data.session.list()
  const projectOfRoot = new Map<string, string | undefined>()
  for (const session of sessions) if (!projectOfRoot.has(session.id)) projectOfRoot.set(session.id, session.projectID)
  const jobs = data.job
  let jobsByRoot = new Map<string, ReturnType<Data["job"]["list"]>>()
  if (jobs !== undefined && typeof jobs.list === "function") {
    try {
      for (const session of sessions) {
        // A root's job list already covers its whole subtree, so reading a child too would list the jobs twice.
        if (session.parentID !== undefined) continue
        const list = jobs.list(session.id)
        if (list.length > 0) jobsByRoot.set(session.id, list)
      }
    } catch {
      jobsByRoot = new Map()
    }
  }
  // The counts read the job lists already gathered, through a job view, instead of listing the store again.
  const countsData: CountsData = {
    session: { list: () => sessions, get: (id) => data.session.get?.(id) },
    job: { list: (id) => jobsByRoot.get(id) ?? [] },
    project: { get: (id) => data.project?.get?.(id) },
  }
  let global = emptyGlobalCounts()
  try {
    global = readGlobalCounts(countsData)
  } catch {
    global = emptyGlobalCounts()
  }
  let agents = emptyAgentTree()
  try {
    agents = readAgentTree({
      // The client's session keeps its model as `id`; the tree names it `modelID`.
      sessions: sessions.map((session) => ({
        ...session,
        model:
          session.model === undefined
            ? undefined
            : { providerID: session.model.providerID, modelID: session.model.id },
      })),
      jobsByRoot,
      // An older server or a test store may lack the live status: everything then reads as idle.
      statusOf: (id) => (typeof data.session.status === "function" ? data.session.status(id) : "idle"),
      projectOfRoot: (id) => projectOfRoot.get(id),
    })
  } catch {
    agents = emptyAgentTree()
  }
  let tokens = EMPTY_TOKEN_STATS
  let usageByProject = new Map<string, TokenStats>()
  try {
    const usage = readUsage(sessions)
    tokens = usage.total
    usageByProject = usage.byProject
  } catch {
    tokens = EMPTY_TOKEN_STATS
    usageByProject = new Map()
  }
  let shells: ShellActivity[] = []
  let shellsError = false
  try {
    shells = readShellStats(data, sessions)
  } catch {
    shellsError = true
  }
  return { global, tokens, usageByProject, agents, shells, shellsError, projectByPath: projectPaths(data, sessions) }
}

/** The most specific project directory containing one of the scope's directories, or undefined when none does. */
function projectIDAt(scope: ProjectScope, projectByPath: ReadonlyMap<string, string>): string | undefined {
  let match: string | undefined
  let matchLength = -1
  for (const directory of collectWorktrees(scope)) {
    const normalizedDirectory = normalizePath(directory)
    if (normalizedDirectory === "") continue
    for (const [root, projectID] of projectByPath) {
      const normalizedRoot = normalizePath(root)
      if (normalizedRoot === "" || !isPathInside(normalizedRoot, normalizedDirectory)) continue
      if (normalizedRoot.length > matchLength) {
        match = projectID
        matchLength = normalizedRoot.length
      }
    }
  }
  return match
}

/** Merges every project's counts into one, keeping each project's activities under their worktree. */
function combined(global: GlobalCounts): ProjectCounts {
  if (global.byProject.size === 0) return emptyProjectCounts()
  const byWorktree = new Map<string, SubagentActivity[]>()
  for (const counts of global.byProject.values()) {
    for (const [directory, activities] of counts.byWorktree) {
      const list = byWorktree.get(directory)
      if (list === undefined) byWorktree.set(directory, [...activities])
      else list.push(...activities)
    }
  }
  return { total: global.total, byWorktree }
}

/**
 * One project's counts, filtered from the already computed global result. A scope with an id reads that project's
 * bucket; without one, its worktree or directory is matched to a project when `projectByPath` knows it. A scope that
 * matches no project reads every project merged, which is what the unscoped read counted before.
 */
export function projectFromGlobal(
  global: GlobalCounts,
  scope: ProjectScope | undefined,
  projectByPath: ReadonlyMap<string, string> = new Map(),
): ProjectCounts {
  const projectID = scope?.id ?? (scope === undefined ? undefined : projectIDAt(scope, projectByPath))
  if (projectID === undefined) return combined(global)
  return global.byProject.get(projectID) ?? emptyProjectCounts()
}

/**
 * One project's usage, filtered from the already computed totals. A scope with an id reads that project's bucket;
 * without one, its worktree or directory is matched to a project when `projectByPath` knows it. A scope that matches
 * no project reads the server total, which is what an unscoped read shows.
 */
export function usageFromProjects(
  total: TokenStats,
  byProject: ReadonlyMap<string, TokenStats>,
  scope: ProjectScope | undefined,
  projectByPath: ReadonlyMap<string, string> = new Map(),
): TokenStats {
  const projectID = scope?.id ?? (scope === undefined ? undefined : projectIDAt(scope, projectByPath))
  if (projectID === undefined) return total
  return byProject.get(projectID) ?? EMPTY_TOKEN_STATS
}

/**
 * The server's derived state as one set of memos. Every accessor reads the same snapshot memo, so an event of the
 * session, job or project store recomputes the aggregation once, however many views read it. `data` is read on every
 * run, so a restarted server is followed; the snapshot of the old generation is released with its memo value.
 */
export function createAggregate(data: () => Data | undefined): Aggregate {
  const snapshot = createMemo((): Snapshot => {
    const source = data()
    return source === undefined ? EMPTY_SNAPSHOT : readSnapshot(source)
  })
  return {
    global: () => snapshot().global,
    project: (scope) => projectFromGlobal(snapshot().global, scope, snapshot().projectByPath),
    usage: (scope) =>
      usageFromProjects(snapshot().tokens, snapshot().usageByProject, scope, snapshot().projectByPath),
    tokens: () => snapshot().tokens,
    agents: () => snapshot().agents,
    shells: () => snapshot().shells,
    shellsError: () => snapshot().shellsError,
  }
}

/** The aggregate a provider wrapped around a render, if any; `useAggregate` prefers it over the module's current. */
// `createContext` types a context without a default as `Context<T | undefined>`; the runtime value is undefined
// outside a provider, which `useAggregate` checks before falling back to the module's current aggregate.
export const AggregateContext: Context<Aggregate> = createContext<Aggregate>() as Context<Aggregate>

/** What every view reads before a server generation is published: no data, so zeros and no shells. */
const EMPTY_AGGREGATE: Aggregate = {
  global: () => emptyGlobalCounts(),
  project: (scope) => projectFromGlobal(emptyGlobalCounts(), scope),
  usage: (scope) => usageFromProjects(EMPTY_TOKEN_STATS, EMPTY_SNAPSHOT.usageByProject, scope),
  tokens: () => EMPTY_TOKEN_STATS,
  agents: () => EMPTY_SNAPSHOT.agents,
  shells: () => [],
  shellsError: () => false,
}

// One aggregate per Data generation, kept weakly so an old generation is collectable once nothing reads it.
const cache = new WeakMap<Data, Aggregate>()
const [current, setCurrent] = createSignal<Aggregate>(EMPTY_AGGREGATE)

/**
 * The stable handle every view reads: its methods follow `current`, so a view that keeps it across a server restart
 * reads the new generation instead of the disposed memos of the old one.
 */
const live: Aggregate = {
  global: () => current().global(),
  project: (scope) => current().project(scope),
  usage: (scope) => current().usage(scope),
  tokens: () => current().tokens(),
  agents: () => current().agents(),
  shells: () => current().shells(),
  shellsError: () => current().shellsError(),
}

/**
 * Follows the given server data and publishes one aggregate per generation. Called once from the window setup, under
 * the plugin's root owner: the widget and the panel render in different slots of the same window and cannot share a
 * Solid provider, so they read the published aggregate instead. A restart replaces `Data`, the old generation's memos
 * are disposed, and the new one is created.
 */
export function provideAggregate(data: () => Data | undefined): void {
  createKeyed(data, (value) => {
    const existing = cache.get(value)
    const aggregate = existing ?? createAggregate(() => value)
    if (existing === undefined) cache.set(value, aggregate)
    setCurrent(aggregate)
    onCleanup(() => {
      if (untrack(current) === aggregate) setCurrent(EMPTY_AGGREGATE)
      // A disposed aggregate must not be reused: if the same Data becomes current again, it gets a fresh one.
      if (cache.get(value) === aggregate) cache.delete(value)
    })
  })
}

/** The aggregate of the current server generation, as provided by `provideAggregate` or a `AggregateContext`. */
export function useAggregate(): Aggregate {
  const provided: Aggregate | undefined = useContext(AggregateContext)
  if (provided !== undefined) return provided
  return live
}

import type { Data } from "@opencode/client/solid"
import { createMemo } from "solid-js"
import type { ProjectScope } from "./project"
import type { SubagentActivity, SubagentJobLike } from "./subagents"
import { toActivities } from "./subagents"
import { collectWorktrees, matchWorktree, type WorktreeSource } from "./worktrees"

/** The subagent activity of a project: how many run in total, and which worktree each one belongs to. */
export interface ProjectCounts {
  /** Every running subagent activity, wherever it runs. */
  total: number
  /**
   * Activities per worktree, in the worktree's own spelling. Activities outside every worktree (or whose directory
   * is unknown) are grouped under the empty key, so no activity is attributed to a worktree it does not run in.
   */
  byWorktree: Map<string, SubagentActivity[]>
}

/** The `byWorktree` key of activities that belong to no known worktree. */
export const OUTSIDE_WORKTREE = ""

/** The subagent activity of every project on one server: how many run in total, and each project's own counts. */
export interface GlobalCounts {
  /** Every running subagent activity on the server, in every project. */
  total: number
  /** Activities per project, keyed by the id of the project its root session belongs to. */
  byProject: Map<string, ProjectCounts>
}

/** A session as the counts read it; compatible with the client's `SessionInfo`. */
export interface CountsSession {
  id: string
  parentID?: string
  projectID?: string
  location?: { directory?: string }
}

/** A project as the global counts read it; compatible with the client's `Project`. */
export interface CountsProject extends WorktreeSource {
  id?: string
  name?: string
  /** The project's root directory, which the client's `Project` calls `canonical`. */
  canonical?: string
}

/** The parts of the server's synced data the counts read. The client's `Data` satisfies it. */
export interface CountsData {
  session: {
    list(): readonly CountsSession[]
    /** One loaded session, undefined when it is not in the store; `SessionInfo` when it is. */
    get?(sessionID: string): CountsSession | undefined
  }
  job?: { list(sessionID: string): readonly SubagentJobLike[] }
  project?: { get?(projectID: string): CountsProject | undefined }
}

/** Empty counts, also the fallback when the server's data has no jobs API. */
export function emptyProjectCounts(): ProjectCounts {
  return { total: 0, byWorktree: new Map() }
}

/** Empty global counts, also the fallback when the server's data has no jobs API. */
export function emptyGlobalCounts(): GlobalCounts {
  return { total: 0, byProject: new Map() }
}

/**
 * Aggregates the running subagent jobs of every session. Only running subagents count: completed, errored and
 * cancelled jobs are dropped, as are other job kinds, and a job listed under several sessions counts once. Each
 * activity is filed under the most specific worktree that contains its directory, or under the empty key when it
 * matches none.
 */
export function aggregateProject(
  jobsBySession: ReadonlyMap<string, readonly SubagentJobLike[]>,
  sessionDirectory: (id: string) => string | undefined,
  worktrees: readonly string[],
): ProjectCounts {
  const byWorktree = new Map<string, SubagentActivity[]>()
  const seen = new Set<string>()
  let total = 0
  for (const jobs of jobsBySession.values()) {
    for (const activity of toActivities(jobs, sessionDirectory)) {
      if (activity.status !== "running") continue
      // The job store lists a job under every session of its tree, so the same job arrives from several sessions.
      if (seen.has(activity.jobID)) continue
      seen.add(activity.jobID)
      const worktree = activity.directory === undefined ? undefined : matchWorktree(activity.directory, worktrees)
      const bucket = worktree ?? OUTSIDE_WORKTREE
      const activities = byWorktree.get(bucket)
      if (activities === undefined) byWorktree.set(bucket, [activity])
      else activities.push(activity)
      total += 1
    }
  }
  return { total, byWorktree }
}

/**
 * Reads the project's counts from the server's synced data. Reads the session and job stores, so it is reactive
 * inside an effect or memo and subscribes to nothing on its own. Server data from a version without the jobs API
 * yields empty counts.
 */
export function readProjectCounts(data: CountsData, project: ProjectScope | undefined): ProjectCounts {
  const jobs = data.job
  if (jobs === undefined || typeof jobs.list !== "function") return emptyProjectCounts()
  const sessions = data.session.list()
  const projectID = project?.id
  const directoryBySession = new Map<string, string | undefined>()
  for (const session of sessions) directoryBySession.set(session.id, session.location?.directory)
  const jobsBySession = new Map<string, readonly SubagentJobLike[]>()
  for (const session of sessions) {
    // `job.list` already covers the session's whole subtree, so reading a child too would count its jobs twice.
    if (session.parentID !== undefined) continue
    // The server lists sessions of every project. Narrow roots to this project when its id is known; without one
    // (only the listed project or a directory is known) keep the previous unscoped read.
    if (projectID !== undefined && session.projectID !== projectID) continue
    const list = jobs.list(session.id)
    if (list.length > 0) jobsBySession.set(session.id, list)
  }
  return aggregateProject(jobsBySession, (id) => directoryBySession.get(id), collectWorktrees(project))
}

/**
 * The project's counts as a memo. Both the server data and the project are read through accessors, so a restarted
 * server (which replaces `ServerRef.data`) is followed instead of keeping the data captured at setup. It updates
 * with the server's session and job stores; it polls nothing.
 */
export function projectCounts(
  data: () => Data,
  project: () => ProjectScope | undefined,
): () => ProjectCounts {
  return createMemo(() => readProjectCounts(data(), project()))
}

/**
 * Aggregates the running subagent jobs of every root session on the server, whichever project it belongs to. Only
 * running subagents count: completed, errored and cancelled jobs are dropped, as are other job kinds, and a job
 * listed under several roots counts once, under the smallest root id that lists it, so the project it counts under
 * does not depend on the server's listing order. An activity belongs to the project of its root session and, inside
 * it, to the most specific worktree containing its directory, or to the empty key when it matches none. A root whose
 * project is unknown files under the empty key too.
 */
export function aggregateGlobal(
  jobsByRoot: ReadonlyMap<string, readonly SubagentJobLike[]>,
  sessionDirectory: (sessionID: string) => string | undefined,
  projectOfRoot: (rootID: string) => string | undefined,
  worktreesOf: (projectID: string) => readonly string[],
): GlobalCounts {
  const byProject = new Map<string, ProjectCounts>()
  // The job store lists a job under every session of its tree, so the same job arrives from several roots. Keep
  // one occurrence per job, from the smallest root id, before counting anything.
  const kept = new Map<string, { rootID: string; activity: SubagentActivity }>()
  for (const [rootID, jobs] of jobsByRoot) {
    for (const activity of toActivities(jobs, sessionDirectory)) {
      if (activity.status !== "running") continue
      const current = kept.get(activity.jobID)
      if (current === undefined || rootID < current.rootID) kept.set(activity.jobID, { rootID, activity })
    }
  }
  // A total order over the kept occurrences, so the counts and their insertion order are the same for any input order.
  const entries = [...kept.values()].sort((left, right) => {
    if (left.rootID !== right.rootID) return left.rootID < right.rootID ? -1 : 1
    return left.activity.jobID < right.activity.jobID ? -1 : left.activity.jobID > right.activity.jobID ? 1 : 0
  })
  let total = 0
  for (const { rootID, activity } of entries) {
    const projectID = projectOfRoot(rootID) ?? OUTSIDE_WORKTREE
    let counts = byProject.get(projectID)
    if (counts === undefined) {
      counts = { total: 0, byWorktree: new Map() }
      byProject.set(projectID, counts)
    }
    const worktrees = worktreesOf(projectID)
    const worktree = activity.directory === undefined ? undefined : matchWorktree(activity.directory, worktrees)
    const bucket = worktree ?? OUTSIDE_WORKTREE
    const activities = counts.byWorktree.get(bucket)
    if (activities === undefined) counts.byWorktree.set(bucket, [activity])
    else activities.push(activity)
    counts.total += 1
    total += 1
  }
  return { total, byProject }
}

/**
 * Reads every project's counts from the server's synced data. Every root session counts, not only the current
 * project's, and a job listed under several roots counts once. A project's worktrees come from the synced project
 * list - the root directory plus the worktrees and sandboxes it found on disk - so a project the store has not
 * loaded contributes none and its activities read as outside them. It reads the session, job and project stores,
 * so it is reactive inside an effect or memo and subscribes to nothing on its own. Server data from a version
 * without the jobs API yields empty counts.
 */
export function readGlobalCounts(data: CountsData): GlobalCounts {
  const jobs = data.job
  if (jobs === undefined || typeof jobs.list !== "function") return emptyGlobalCounts()
  const sessions = data.session.list()
  const projectBySession = new Map<string, string | undefined>()
  const directoryBySession = new Map<string, string | undefined>()
  for (const session of sessions) {
    projectBySession.set(session.id, session.projectID)
    directoryBySession.set(session.id, session.location?.directory)
  }
  const jobsByRoot = new Map<string, readonly SubagentJobLike[]>()
  for (const session of sessions) {
    // `job.list` already covers the session's whole subtree, so reading a child too would count its jobs twice.
    if (session.parentID !== undefined) continue
    const list = jobs.list(session.id)
    if (list.length > 0) jobsByRoot.set(session.id, list)
  }
  const worktreesByProject = new Map<string, readonly string[]>()
  const worktreesOf = (projectID: string): readonly string[] => {
    const cached = worktreesByProject.get(projectID)
    if (cached !== undefined) return cached
    const project: CountsProject | undefined = data.project?.get?.(projectID)
    // The client's Project keeps the root in `canonical` and what it found on disk in `sandboxes`.
    const collected = project === undefined ? [] : collectWorktrees({ ...project, worktree: project.canonical })
    worktreesByProject.set(projectID, collected)
    return collected
  }
  return aggregateGlobal(
    jobsByRoot,
    (sessionID) => data.session.get?.(sessionID)?.location?.directory ?? directoryBySession.get(sessionID),
    (rootID) => projectBySession.get(rootID),
    worktreesOf,
  )
}

import type { Data } from "@opencode/client/solid"
import { createMemo } from "solid-js"
import type { ProjectScope } from "./project"
import type { SubagentActivity, SubagentJobLike } from "./subagents"
import { toActivities } from "./subagents"
import { collectWorktrees, matchWorktree } from "./worktrees"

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

/** A session as the counts read it; compatible with the client's `SessionInfo`. */
export interface CountsSession {
  id: string
  parentID?: string
  projectID?: string
  location?: { directory?: string }
}

/** The parts of the server's synced data the counts read. The client's `Data` satisfies it. */
export interface CountsData {
  session: { list(): readonly CountsSession[] }
  job?: { list(sessionID: string): readonly SubagentJobLike[] }
}

/** Empty counts, also the fallback when the server's data has no jobs API. */
export function emptyProjectCounts(): ProjectCounts {
  return { total: 0, byWorktree: new Map() }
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

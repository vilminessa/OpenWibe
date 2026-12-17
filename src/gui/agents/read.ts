import type { AgentJobLike, AgentSessionLike, AgentTree } from "./tree"
import { buildAgentTree } from "./tree"

/** What `readAgentTree` reads: the server's sessions and jobs, plus the live status and project of a root. */
export interface ReadAgentTreeInput {
  sessions: readonly AgentSessionLike[]
  jobsByRoot: ReadonlyMap<string, readonly AgentJobLike[]>
  statusOf: (id: string) => "idle" | "running"
  projectOfRoot: (id: string) => string | undefined
}

/**
 * Reads the agent tree from the server's synced data. The job store lists a job under every session of its tree, so
 * duplicates are dropped by job id before the tree is built (the first occurrence is kept). It reads plain values, so
 * it is reactive inside an effect or memo and subscribes to nothing on its own.
 */
export function readAgentTree(input: ReadAgentTreeInput): AgentTree {
  const seen = new Set<string>()
  const jobsByRoot = new Map<string, AgentJobLike[]>()
  for (const [rootID, jobs] of input.jobsByRoot) {
    const kept: AgentJobLike[] = []
    for (const job of jobs) {
      if (seen.has(job.id)) continue
      seen.add(job.id)
      kept.push(job)
    }
    jobsByRoot.set(rootID, kept)
  }
  return buildAgentTree({
    sessions: input.sessions,
    jobsByRoot,
    statusOf: input.statusOf,
    projectOfRoot: input.projectOfRoot,
  })
}

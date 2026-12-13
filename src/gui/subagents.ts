/**
 * The fields of a job this module reads; compatible with the client's `JobSubagent`, while staying open enough
 * for older payloads that lack some fields.
 */
export interface SubagentJobLike {
  id: string
  sessionID: string
  kind: string
  status: string
  childSessionID?: string
  agent?: string
  description?: string
  time?: { started?: number; completed?: number }
}

/** A subagent job reduced to what the UI shows. */
export interface SubagentActivity {
  jobID: string
  parentSessionID: string
  sessionID: string
  agent?: string
  description?: string
  status: "running" | "completed" | "error" | "cancelled"
  directory?: string
  started?: number
  completed?: number
}

function toStatus(status: string): SubagentActivity["status"] | undefined {
  switch (status) {
    case "running":
    case "completed":
    case "error":
    case "cancelled":
      return status
    default:
      return undefined
  }
}

/**
 * Converts subagent jobs into activities, keeping each job's status. Jobs of other kinds, jobs without a child
 * session, and jobs with an unrecognized status are skipped. The directory is looked up for the child session,
 * which is where the subagent runs.
 */
export function toActivities(
  jobs: readonly SubagentJobLike[],
  sessionDirectory: (sessionID: string) => string | undefined,
): SubagentActivity[] {
  const activities: SubagentActivity[] = []
  for (const job of jobs) {
    if (job.kind !== "subagent" || job.childSessionID === undefined) continue
    const status = toStatus(job.status)
    if (status === undefined) continue
    activities.push({
      jobID: job.id,
      parentSessionID: job.sessionID,
      sessionID: job.childSessionID,
      agent: job.agent,
      description: job.description,
      status,
      directory: sessionDirectory(job.childSessionID),
      started: job.time?.started,
      completed: job.time?.completed,
    })
  }
  return activities
}

/**
 * The fields of a job the shell stats read; compatible with the client's `JobInfo`, while staying open enough for
 * older payloads that lack some fields.
 */
export interface ShellJobLike {
  id: string
  kind: string
  status: string
  sessionID: string
  command?: string
  time?: { started?: number; completed?: number }
}

/** A running shell command reduced to what the UI shows. */
export interface ShellActivity {
  jobID: string
  sessionID: string
  command?: string
  started?: number
  directory?: string
  /** The project of the root session the job was listed under, when it is known. */
  projectID?: string
}

/**
 * Collects the running shell commands of every root's job list. Jobs of other kinds or statuses are dropped, a job
 * listed under several roots counts once (the first listing wins), and a command's directory is the directory of the
 * session that started it. Each command carries the project of the root that listed it, as `projectOfRoot` reports
 * it. The result is ordered by start time - oldest, so longest running, first, jobs without one last - then by job
 * id, so the same jobs always read in the same order.
 */
export function aggregateShells(
  jobsByRoot: ReadonlyMap<string, readonly ShellJobLike[]>,
  sessionDirectory: (sessionID: string) => string | undefined,
  projectOfRoot?: (rootID: string) => string | undefined,
): ShellActivity[] {
  const kept = new Map<string, ShellActivity>()
  for (const [rootID, jobs] of jobsByRoot) {
    for (const job of jobs) {
      if (job.kind !== "shell" || job.status !== "running") continue
      if (kept.has(job.id)) continue
      kept.set(job.id, {
        jobID: job.id,
        sessionID: job.sessionID,
        command: job.command,
        started: job.time?.started,
        directory: sessionDirectory(job.sessionID),
        projectID: projectOfRoot?.(rootID),
      })
    }
  }
  return [...kept.values()].sort((left, right) => {
    if (left.started !== right.started) {
      if (left.started === undefined) return 1
      if (right.started === undefined) return -1
      return left.started - right.started
    }
    return left.jobID < right.jobID ? -1 : left.jobID > right.jobID ? 1 : 0
  })
}

/**
 * Groups running shells by the project they run in, keeping each project's order from the aggregation. Shells whose
 * project is unknown are filed under the empty key `""` instead of being dropped, so a caller can still count or show
 * them; no real project has an empty id.
 */
export function shellsByProject(shells: readonly ShellActivity[]): Map<string, ShellActivity[]> {
  const byProject = new Map<string, ShellActivity[]>()
  for (const shell of shells) {
    const projectID = shell.projectID ?? ""
    const list = byProject.get(projectID)
    if (list === undefined) byProject.set(projectID, [shell])
    else list.push(shell)
  }
  return byProject
}

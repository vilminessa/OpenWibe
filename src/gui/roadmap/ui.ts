/**
 * The roadmap tab's pure logic: which stages a filter shows, which session a stage opens, how long a stage has been
 * in its state, and the one edit the claim lifecycle leaves to the user (clearing a stale owner). No DOM, no I/O.
 */
import type { ProjectCounts } from "../counts"
import type { SubagentActivity } from "../subagents"
import type { RoadmapFile, RoadmapStage } from "./model"
import type { StageActivityMatch } from "./match"

/** The filters above the stage list. */
export const STAGE_FILTERS = ["all", "running", "done", "blocked"] as const

/** One stage filter. */
export type StageFilter = (typeof STAGE_FILTERS)[number]

/** A stage that takes no more work: done or cancelled. */
export function isClosed(stage: RoadmapStage): boolean {
  return stage.status === "done" || stage.status === "cancelled"
}

/**
 * The stages a filter shows: everything for `all`; the stages being worked on (in progress or waiting for review) for
 * `running`; done stages for `done`; blocked stages for `blocked`. Cancelled stages show only under `all`.
 */
export function filterStages(stages: readonly RoadmapStage[], filter: StageFilter): RoadmapStage[] {
  switch (filter) {
    case "running":
      return stages.filter((stage) => stage.status === "in_progress" || stage.status === "review")
    case "done":
      return stages.filter((stage) => stage.status === "done")
    case "blocked":
      return stages.filter((stage) => stage.status === "blocked")
    default:
      return [...stages]
  }
}

/** Every running subagent of the project, whichever worktree it belongs to. */
export function allActivities(counts: ProjectCounts): SubagentActivity[] {
  return [...counts.byWorktree.values()].flat()
}

/** How many agents run on a stage. */
export function runningCount(match: StageActivityMatch | undefined): number {
  return match?.running.length ?? 0
}

/**
 * The session a stage opens: the first running agent's, else the owner's, else the last finished agent's. Undefined
 * when the stage never had one.
 */
export function stageSession(stage: RoadmapStage, match: StageActivityMatch | undefined): string | undefined {
  const running = match?.running[0]?.sessionID
  if (running !== undefined) return running
  if (stage.owner?.sessionID !== undefined) return stage.owner.sessionID
  return match?.finished[0]?.sessionID
}

/** A session id shortened for a row: the `ses_` prefix and all but the first characters are dropped. */
export function shortSession(id: string): string {
  const bare = id.startsWith("ses_") || id.startsWith("ses-") ? id.slice(4) : id
  return bare.length > 8 ? `${bare.slice(0, 8)}…` : bare
}

/** A time in an ISO string, or undefined when it is missing or does not parse. */
function timeOf(value: string | undefined): number | undefined {
  if (value === undefined || value === "") return undefined
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : undefined
}

/**
 * How long a stage has been in its current state: from its last status change (or claim, or update) to its finish
 * time, or to `now` while it is unfinished. Undefined when no timestamp parses.
 */
export function stageElapsed(stage: RoadmapStage, now: number): number | undefined {
  const start = timeOf(stage.statusChangedAt ?? stage.owner?.claimedAt ?? stage.createdAt ?? stage.updatedAt)
  if (start === undefined) return undefined
  const end = timeOf(stage.finishedAt) ?? now
  return Math.max(0, end - start)
}

/** An elapsed time as the largest whole unit that fits it. */
export interface ElapsedParts {
  value: number
  unit: "s" | "m" | "h" | "d"
}

/** Splits milliseconds into a value and the largest whole unit (seconds, minutes, hours, days) that fits. */
export function elapsedParts(ms: number): ElapsedParts {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (seconds < 60) return { value: seconds, unit: "s" }
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return { value: minutes, unit: "m" }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return { value: hours, unit: "h" }
  return { value: Math.floor(hours / 24), unit: "d" }
}

/**
 * Clears a stage's owner, as a user does when the worker that claimed it is gone: an in-progress stage falls back to
 * planned, and the change times are updated. Unlike `releaseStage` this is not bound by the owner check. Returns
 * undefined when the stage does not exist; the input roadmap is not modified.
 */
export function resetStageOwner(roadmap: RoadmapFile, stageID: string, now: string): RoadmapFile | undefined {
  const stage = roadmap.stages.find((candidate) => candidate.id === stageID)
  if (stage === undefined) return undefined
  const { owner: _owner, ...rest } = stage
  const status = stage.status === "in_progress" ? "planned" : stage.status
  const next: RoadmapStage = { ...rest, status, updatedAt: now }
  if (status !== stage.status) next.statusChangedAt = now
  return { ...roadmap, stages: roadmap.stages.map((candidate) => (candidate.id === stageID ? next : candidate)) }
}

/**
 * Ties roadmap stages to the subagent activities that work on them. An activity belongs to a stage when its session
 * is the stage's owner session, or else when its description carries a `roadmap:<stage id>` marker.
 */
import type { SubagentActivity } from "../subagents"
import type { RoadmapStage } from "./model"

/** The subagent activities of one stage. */
export interface StageActivityMatch {
  stageID: string
  /** Activities still running on the stage. */
  running: SubagentActivity[]
  /** Activities that ended (completed, errored or cancelled). */
  finished: SubagentActivity[]
  /** The stage reads as in progress with an owner, but no activity of it runs: its worker is probably gone. */
  stale: boolean
}

const MARKER = "roadmap:"
/** Characters that end a marker id inside a description. */
const MARKER_STOP = /[\s,;()[\]{}<>"']/
/** Sentence punctuation that sticks to a marker at the end of a description. */
const MARKER_TRAILING = /[.!?]+$/

/** The ids a description marks, in the order they appear. */
function markerIDs(description: string): string[] {
  const ids: string[] = []
  let index = description.indexOf(MARKER)
  while (index !== -1) {
    let end = index + MARKER.length
    while (end < description.length && !MARKER_STOP.test(description[end])) end += 1
    const id = description.slice(index + MARKER.length, end).replace(MARKER_TRAILING, "")
    if (id !== "") ids.push(id)
    index = description.indexOf(MARKER, end)
  }
  return ids
}

function compare(left: string, right: string): number {
  if (left < right) return -1
  if (left > right) return 1
  return 0
}

/**
 * Matches activities to stages and returns one entry per stage. The owner session wins over a marker, so an
 * activity whose session claims a stage counts there even when its description names another. Ties between stages
 * claiming the same session go to the stage with the smaller order, then id. A stage is stale when it is in
 * progress, has an owner session and no running activity: the subagent probably died without finishing it.
 */
export function matchStageActivities(
  stages: readonly RoadmapStage[],
  activities: readonly SubagentActivity[],
): Map<string, StageActivityMatch> {
  const matches = new Map<string, StageActivityMatch>()
  const stageBySession = new Map<string, string>()
  const ordered = [...stages].sort((left, right) => left.order - right.order || compare(left.id, right.id))
  for (const stage of ordered) {
    matches.set(stage.id, { stageID: stage.id, running: [], finished: [], stale: false })
    const sessionID = stage.owner?.sessionID
    if (sessionID !== undefined && !stageBySession.has(sessionID)) stageBySession.set(sessionID, stage.id)
  }

  const ids = new Set(stages.map((stage) => stage.id))
  for (const activity of activities) {
    let stageID = stageBySession.get(activity.sessionID)
    if (stageID === undefined && activity.description !== undefined) {
      for (const id of markerIDs(activity.description)) {
        if (!ids.has(id)) continue
        stageID = id
        break
      }
    }
    if (stageID === undefined) continue
    const match = matches.get(stageID)
    if (match === undefined) continue
    if (activity.status === "running") match.running.push(activity)
    else match.finished.push(activity)
  }

  for (const stage of stages) {
    const match = matches.get(stage.id)
    if (match === undefined) continue
    match.stale = stage.status === "in_progress" && stage.owner?.sessionID !== undefined && match.running.length === 0
  }
  return matches
}

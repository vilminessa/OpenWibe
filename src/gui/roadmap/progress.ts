/**
 * The roadmap's progress and display order: how many stages are done, how they sort and how they group by phase.
 * Pure functions over a parsed roadmap; nothing here reads time or state.
 */
import type { RoadmapFile, RoadmapStage, StageStatus } from "./model"
import { STAGE_STATUSES } from "./model"

/** How far a roadmap is: finished stages against the stages that still count. */
export interface RoadmapProgress {
  /** Stages with status done. */
  done: number
  /** Stages that still count: everything except cancelled ones. */
  total: number
  /** done / total, or 0 when nothing counts. */
  ratio: number
  /** How many stages have each status, cancelled included. */
  byStatus: Record<StageStatus, number>
}

/** A roadmap's progress. Cancelled stages are counted by status but not in the total or the ratio. */
export function progressOf(roadmap: RoadmapFile): RoadmapProgress {
  const byStatus = {} as Record<StageStatus, number>
  for (const status of STAGE_STATUSES) byStatus[status] = 0
  let done = 0
  let total = 0
  for (const stage of roadmap.stages) {
    byStatus[stage.status] += 1
    if (stage.status === "cancelled") continue
    total += 1
    if (stage.status === "done") done += 1
  }
  return { done, total, ratio: total === 0 ? 0 : done / total, byStatus }
}

/** How urgently a stage's status wants attention; lower sorts first. */
const STATUS_RANK: Record<StageStatus, number> = {
  in_progress: 0,
  review: 1,
  blocked: 2,
  planned: 3,
  done: 4,
  cancelled: 5,
}

function compare(left: string, right: string): number {
  if (left < right) return -1
  if (left > right) return 1
  return 0
}

/**
 * Stages in display order: active work first (in progress, review, blocked), then planned, then finished and
 * cancelled; ties go by order and then id, so the order is total. The input is not modified.
 */
export function sortStages(stages: readonly RoadmapStage[]): RoadmapStage[] {
  return [...stages].sort((left, right) => {
    const leftRank = STATUS_RANK[left.status] ?? STAGE_STATUSES.length
    const rightRank = STATUS_RANK[right.status] ?? STAGE_STATUSES.length
    if (leftRank !== rightRank) return leftRank - rightRank
    if (left.order !== right.order) return left.order - right.order
    return compare(left.id, right.id)
  })
}

/** Stages of one phase, sorted for display. */
export interface StageGroup {
  phase: string | undefined
  stages: RoadmapStage[]
}

/**
 * Stages grouped by phase. Groups appear in the order their first stage appears in the input (an empty phase counts
 * as none), and the stages of each group are sorted with `sortStages`. Feed the function a sorted list to order the
 * groups by it too.
 */
export function groupByPhase(stages: readonly RoadmapStage[]): StageGroup[] {
  const groups = new Map<string | undefined, RoadmapStage[]>()
  for (const stage of stages) {
    const phase = stage.phase === "" ? undefined : stage.phase
    const group = groups.get(phase)
    if (group === undefined) groups.set(phase, [stage])
    else group.push(stage)
  }
  return [...groups].map(([phase, group]) => ({ phase, stages: sortStages(group) }))
}

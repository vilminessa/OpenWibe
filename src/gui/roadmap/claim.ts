/**
 * Stage lifecycle: claiming a stage for a subagent, finishing, releasing, adding and patching stages. Every
 * function returns new values and leaves its input untouched; time is always passed in as an ISO string.
 */
import type { RoadmapFile, RoadmapStage, StageOwner, StageStatus } from "./model"
import { isStageStatus } from "./model"

/** The outcome of a lifecycle change: the changed roadmap and stage, or why nothing changed. */
export type ClaimResult =
  | { ok: true; roadmap: RoadmapFile; stage: RoadmapStage }
  | { ok: false; reason: "missing" | "owned" | "closed" }

/** What a claim records about the worker. */
export interface ClaimInput {
  stageID: string
  sessionID?: string
  agent?: string
  jobID?: string
  now: string
}

/** What a finish records. */
export interface FinishInput {
  stageID: string
  sessionID?: string
  status: "review" | "blocked" | "done"
  notes?: string
  now: string
}

/** What a release records. */
export interface ReleaseInput {
  stageID: string
  sessionID?: string
  now: string
}

/** What an added stage gets; everything but the title has a default. */
export interface AddStageInput {
  title: string
  description?: string
  phase?: string
  order?: number
  now: string
}

/** The editable fields of a stage. */
export interface StagePatch {
  title?: string
  description?: string
  notes?: string
  status?: StageStatus
  order?: number
  phase?: string
}

function findStage(roadmap: RoadmapFile, stageID: string): RoadmapStage | undefined {
  return roadmap.stages.find((stage) => stage.id === stageID)
}

/** Whether the stage is over: done or cancelled stages take no more claims or finishes. */
function isClosed(stage: RoadmapStage): boolean {
  return stage.status === "done" || stage.status === "cancelled"
}

/** Whether another session owns the stage. A stage without an owner session is free for anyone. */
function isOwnedByOther(stage: RoadmapStage, sessionID: string | undefined): boolean {
  const owner = stage.owner?.sessionID
  if (owner === undefined) return false
  return sessionID === undefined || sessionID !== owner
}

function replaceStage(roadmap: RoadmapFile, stageID: string, next: RoadmapStage): RoadmapFile {
  return { ...roadmap, stages: roadmap.stages.map((stage) => (stage.id === stageID ? next : stage)) }
}

/** The stage without a finished timestamp; spread keeps every other field, known or not. */
function unfinished(stage: RoadmapStage): RoadmapStage {
  const { finishedAt: _finishedAt, ...rest } = stage
  return rest
}

/**
 * Claims a stage for a session: it becomes in progress and records the owner, the agent and the job. Claiming a
 * stage another session owns fails, as does claiming a done or cancelled one; the same session may claim again,
 * which only refreshes the claim time. A stage already in progress keeps its status change time.
 */
export function claimStage(roadmap: RoadmapFile, input: ClaimInput): ClaimResult {
  const stage = findStage(roadmap, input.stageID)
  if (stage === undefined) return { ok: false, reason: "missing" }
  if (isClosed(stage)) return { ok: false, reason: "closed" }
  if (isOwnedByOther(stage, input.sessionID)) return { ok: false, reason: "owned" }

  const owner: StageOwner = { ...(stage.owner ?? {}), claimedAt: input.now }
  if (input.sessionID !== undefined) owner.sessionID = input.sessionID
  if (input.agent !== undefined) owner.agent = input.agent
  if (input.jobID !== undefined) owner.jobID = input.jobID

  const next: RoadmapStage = {
    ...unfinished(stage),
    status: "in_progress",
    owner,
    updatedAt: input.now,
  }
  if (stage.status !== "in_progress") next.statusChangedAt = input.now
  return { ok: true, roadmap: replaceStage(roadmap, stage.id, next), stage: next }
}

/**
 * Finishes a stage for review, as blocked or as done. Only the owner session (or anyone, when the stage has no
 * owner session) may finish it, and a done or cancelled stage is closed. Done records the finish time; the notes,
 * when given, replace the stage's own.
 */
export function finishStage(roadmap: RoadmapFile, input: FinishInput): ClaimResult {
  const stage = findStage(roadmap, input.stageID)
  if (stage === undefined) return { ok: false, reason: "missing" }
  if (isClosed(stage)) return { ok: false, reason: "closed" }
  if (isOwnedByOther(stage, input.sessionID)) return { ok: false, reason: "owned" }

  let next: RoadmapStage = {
    ...stage,
    status: input.status,
    updatedAt: input.now,
    statusChangedAt: input.now,
  }
  if (input.notes !== undefined) next.notes = input.notes
  if (input.status === "done") next.finishedAt = input.now
  else next = unfinished(next)
  return { ok: true, roadmap: replaceStage(roadmap, stage.id, next), stage: next }
}

/**
 * Releases a stage: its owner is cleared and an in-progress stage falls back to planned. Only the owner session
 * (or anyone, when there is none) may release it, and a done or cancelled stage is closed.
 */
export function releaseStage(roadmap: RoadmapFile, input: ReleaseInput): ClaimResult {
  const stage = findStage(roadmap, input.stageID)
  if (stage === undefined) return { ok: false, reason: "missing" }
  if (isClosed(stage)) return { ok: false, reason: "closed" }
  if (isOwnedByOther(stage, input.sessionID)) return { ok: false, reason: "owned" }

  const { owner: _owner, ...rest } = stage
  const status: StageStatus = stage.status === "in_progress" ? "planned" : stage.status
  const next: RoadmapStage = { ...rest, status, updatedAt: input.now }
  if (status !== stage.status) next.statusChangedAt = input.now
  return { ok: true, roadmap: replaceStage(roadmap, stage.id, next), stage: next }
}

/** A title as an id: lower case, runs of anything that is not a letter or digit as one dash, no edge dashes. */
function slug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
  return base === "" ? "stage" : base
}

/** The order after every stage: one more than the highest, or 0 for an empty roadmap. */
function nextOrder(stages: readonly RoadmapStage[]): number {
  let highest = -1
  for (const stage of stages) highest = Math.max(highest, stage.order)
  return highest + 1
}

/**
 * Adds a planned stage. Its id comes from the title, with a numeric suffix when that id is taken; its order is the
 * given one or follows the last stage.
 */
export function addStage(
  roadmap: RoadmapFile,
  input: AddStageInput,
): { roadmap: RoadmapFile; stage: RoadmapStage } {
  const ids = new Set(roadmap.stages.map((stage) => stage.id))
  const base = slug(input.title)
  let id = base
  let suffix = 2
  while (ids.has(id)) {
    id = `${base}-${suffix}`
    suffix += 1
  }
  const stage: RoadmapStage = {
    id,
    title: input.title,
    status: "planned",
    order: input.order ?? nextOrder(roadmap.stages),
    createdAt: input.now,
    updatedAt: input.now,
  }
  if (input.description !== undefined) stage.description = input.description
  if (input.phase !== undefined) stage.phase = input.phase
  return { roadmap: { ...roadmap, stages: [...roadmap.stages, stage] }, stage }
}

/**
 * Edits a stage's fields. A status change updates its change time and, for done, its finish time; leaving done
 * clears it. An empty phase removes the field. Returns undefined when the stage does not exist.
 */
export function patchStage(
  roadmap: RoadmapFile,
  stageID: string,
  patch: StagePatch,
  now: string,
): RoadmapFile | undefined {
  const stage = findStage(roadmap, stageID)
  if (stage === undefined) return undefined
  const next: RoadmapStage = { ...stage, updatedAt: now }
  if (patch.title !== undefined) next.title = patch.title
  if (patch.description !== undefined) next.description = patch.description
  if (patch.notes !== undefined) next.notes = patch.notes
  if (patch.order !== undefined) next.order = patch.order
  if (patch.phase !== undefined) {
    if (patch.phase === "") delete next.phase
    else next.phase = patch.phase
  }
  if (patch.status !== undefined && isStageStatus(patch.status) && patch.status !== stage.status) {
    next.status = patch.status
    next.statusChangedAt = now
    if (patch.status === "done") next.finishedAt = now
    else delete next.finishedAt
  }
  return replaceStage(roadmap, stageID, next)
}

/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { RoadmapFile, RoadmapStage, StageStatus } from "./model"
import { groupByPhase, progressOf, sortStages } from "./progress"

function stage(id: string, status: StageStatus = "planned", order = 0, phase?: string): RoadmapStage {
  const stage: RoadmapStage = { id, title: id, status, order, updatedAt: "t" }
  if (phase !== undefined) stage.phase = phase
  return stage
}

function roadmap(...stages: RoadmapStage[]): RoadmapFile {
  return { version: 1, stages }
}

describe("progressOf", () => {
  test("is empty for an empty roadmap", () => {
    expect(progressOf(roadmap())).toEqual({
      done: 0,
      total: 0,
      ratio: 0,
      byStatus: { planned: 0, in_progress: 0, blocked: 0, review: 0, done: 0, cancelled: 0 },
    })
  })

  test("is complete when every stage is done", () => {
    const progress = progressOf(roadmap(stage("a", "done"), stage("b", "done")))
    expect(progress.done).toBe(2)
    expect(progress.total).toBe(2)
    expect(progress.ratio).toBe(1)
  })

  test("does not count cancelled stages in the total but reports them by status", () => {
    const progress = progressOf(roadmap(stage("a", "done"), stage("b", "cancelled")))
    expect(progress.done).toBe(1)
    expect(progress.total).toBe(1)
    expect(progress.ratio).toBe(1)
    expect(progress.byStatus.cancelled).toBe(1)
  })

  test("does not count in-progress stages as done", () => {
    const progress = progressOf(roadmap(stage("a", "in_progress")))
    expect(progress.done).toBe(0)
    expect(progress.total).toBe(1)
    expect(progress.ratio).toBe(0)
  })

  test("ratios done against every non-cancelled stage", () => {
    const progress = progressOf(
      roadmap(stage("a", "done"), stage("b", "review"), stage("c", "planned"), stage("d", "cancelled")),
    )
    expect(progress.done).toBe(1)
    expect(progress.total).toBe(3)
    expect(progress.ratio).toBeCloseTo(1 / 3)
  })

  test("counts every status", () => {
    const progress = progressOf(
      roadmap(
        stage("a", "planned"),
        stage("b", "in_progress"),
        stage("c", "blocked"),
        stage("d", "review"),
        stage("e", "done"),
        stage("f", "done"),
        stage("g", "cancelled"),
      ),
    )
    expect(progress.byStatus).toEqual({
      planned: 1,
      in_progress: 1,
      blocked: 1,
      review: 1,
      done: 2,
      cancelled: 1,
    })
  })
})

describe("sortStages", () => {
  test("orders by status rank: in progress, review, blocked, planned, done, cancelled", () => {
    const input = [
      stage("a", "cancelled"),
      stage("b", "done"),
      stage("c", "planned"),
      stage("d", "blocked"),
      stage("e", "review"),
      stage("f", "in_progress"),
    ]
    expect(sortStages(input).map((entry) => entry.status)).toEqual([
      "in_progress",
      "review",
      "blocked",
      "planned",
      "done",
      "cancelled",
    ])
  })

  test("breaks ties by order, then id", () => {
    const input = [stage("b", "planned", 2), stage("a", "planned", 2), stage("c", "planned", 1)]
    expect(sortStages(input).map((entry) => entry.id)).toEqual(["c", "a", "b"])
  })

  test("does not modify the input", () => {
    const input = [stage("b", "done"), stage("a", "in_progress")]
    const before = JSON.stringify(input)
    sortStages(input)
    expect(JSON.stringify(input)).toBe(before)
  })

  test("returns a new array", () => {
    const input = [stage("a")]
    expect(sortStages(input)).not.toBe(input)
  })
})

describe("groupByPhase", () => {
  test("groups by phase in first-appearance order and sorts each group", () => {
    const input = [
      stage("a", "planned", 0, "build"),
      stage("b", "in_progress", 1, "design"),
      stage("c", "done", 2, "build"),
      stage("d", "review", 3),
    ]
    const groups = groupByPhase(input)
    expect(groups.map((group) => group.phase)).toEqual(["build", "design", undefined])
    expect(groups[0].stages.map((entry) => entry.id)).toEqual(["a", "c"])
    expect(groups[1].stages.map((entry) => entry.id)).toEqual(["b"])
    expect(groups[2].stages.map((entry) => entry.id)).toEqual(["d"])
  })

  test("treats an empty phase as no phase", () => {
    const groups = groupByPhase([stage("a", "planned", 0, ""), stage("b", "planned", 1)])
    expect(groups).toHaveLength(1)
    expect(groups[0].phase).toBeUndefined()
    expect(groups[0].stages.map((entry) => entry.id)).toEqual(["a", "b"])
  })

  test("is empty for no stages", () => {
    expect(groupByPhase([])).toEqual([])
  })
})

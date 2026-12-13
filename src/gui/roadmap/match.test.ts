/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { SubagentActivity } from "../subagents"
import type { RoadmapStage } from "./model"
import { matchStageActivities } from "./match"

function stage(overrides: Partial<RoadmapStage> & { id: string }): RoadmapStage {
  return { title: overrides.id, status: "planned", order: 0, updatedAt: "t", ...overrides }
}

function activity(overrides: Partial<SubagentActivity> & { jobID: string }): SubagentActivity {
  return { parentSessionID: "parent", sessionID: "child", status: "running", ...overrides }
}

describe("matchStageActivities", () => {
  test("returns an entry for every stage, even without activities", () => {
    const matches = matchStageActivities([stage({ id: "a" }), stage({ id: "b" })], [])
    expect([...matches.keys()]).toEqual(["a", "b"])
    expect(matches.get("a")).toEqual({ stageID: "a", running: [], finished: [], stale: false })
  })

  test("matches an activity by the owner session", () => {
    const s = stage({ id: "a", owner: { sessionID: "s1" } })
    const running = activity({ jobID: "j1", sessionID: "s1" })
    expect(matchStageActivities([s], [running]).get("a")?.running).toEqual([running])
  })

  test("matches an activity by a roadmap marker in its description", () => {
    const s = stage({ id: "stage-1" })
    const running = activity({ jobID: "j1", description: "Working on roadmap:stage-1 now" })
    expect(matchStageActivities([s], [running]).get("stage-1")?.running).toEqual([running])
  })

  test("the owner session wins over a marker", () => {
    const owned = stage({ id: "a", owner: { sessionID: "s1" } })
    const marked = stage({ id: "b" })
    const running = activity({ jobID: "j1", sessionID: "s1", description: "roadmap:b" })
    const matches = matchStageActivities([owned, marked], [running])
    expect(matches.get("a")?.running).toEqual([running])
    expect(matches.get("b")?.running).toEqual([])
  })

  test("matches ids with special characters exactly", () => {
    const stages = [stage({ id: "stage.one" }), stage({ id: "a+b" }), stage({ id: "stage" })]
    const activities = [
      activity({ jobID: "j1", description: "roadmap:stage.one" }),
      activity({ jobID: "j2", description: "[roadmap:a+b]." }),
      activity({ jobID: "j3", description: "roadmap:stage-1" }),
    ]
    const matches = matchStageActivities(stages, activities)
    expect(matches.get("stage.one")?.running.map((entry) => entry.jobID)).toEqual(["j1"])
    expect(matches.get("a+b")?.running.map((entry) => entry.jobID)).toEqual(["j2"])
    // `stage-1` is not `stage`: a marker matches the whole id, not its prefix.
    expect(matches.get("stage")?.running).toEqual([])
  })

  test("ignores markers that name no stage", () => {
    const running = activity({ jobID: "j1", description: "roadmap:ghost" })
    expect(matchStageActivities([stage({ id: "a" })], [running]).get("a")?.running).toEqual([])
  })

  test("takes the first marker that names a stage", () => {
    const running = activity({ jobID: "j1", description: "roadmap:ghost roadmap:a" })
    expect(matchStageActivities([stage({ id: "a" })], [running]).get("a")?.running).toEqual([running])
  })

  test("collects several running activities on one stage", () => {
    const stages = [stage({ id: "a" })]
    const activities = [
      activity({ jobID: "j1", description: "roadmap:a" }),
      activity({ jobID: "j2", description: "roadmap:a" }),
    ]
    expect(matchStageActivities(stages, activities).get("a")?.running.map((entry) => entry.jobID)).toEqual([
      "j1",
      "j2",
    ])
  })

  test("puts finished activities into finished, never into running", () => {
    const stages = [stage({ id: "a" })]
    const activities = [
      activity({ jobID: "j1", description: "roadmap:a", status: "completed" }),
      activity({ jobID: "j2", description: "roadmap:a", status: "error" }),
      activity({ jobID: "j3", description: "roadmap:a", status: "cancelled" }),
    ]
    const match = matchStageActivities(stages, activities).get("a")
    expect(match?.running).toEqual([])
    expect(match?.finished.map((entry) => entry.jobID)).toEqual(["j1", "j2", "j3"])
  })

  test("ignores activities of unknown sessions without a marker", () => {
    const running = activity({ jobID: "j1", sessionID: "ghost" })
    const matches = matchStageActivities([stage({ id: "a" })], [running])
    expect(matches.get("a")?.running).toEqual([])
  })

  test("is stale when a stage is in progress with an owner but nothing runs", () => {
    const s = stage({ id: "a", status: "in_progress", owner: { sessionID: "s1" } })
    expect(matchStageActivities([s], []).get("a")?.stale).toBe(true)
  })

  test("is not stale while an activity runs", () => {
    const s = stage({ id: "a", status: "in_progress", owner: { sessionID: "s1" } })
    const running = activity({ jobID: "j1", sessionID: "s1" })
    expect(matchStageActivities([s], [running]).get("a")?.stale).toBe(false)
  })

  test("is not stale without an owner session or outside in progress", () => {
    const noOwner = stage({ id: "a", status: "in_progress" })
    const planned = stage({ id: "b", status: "planned", owner: { sessionID: "s1" } })
    const matches = matchStageActivities([noOwner, planned], [])
    expect(matches.get("a")?.stale).toBe(false)
    expect(matches.get("b")?.stale).toBe(false)
  })

  test("a finished activity does not make a stage non-stale", () => {
    const s = stage({ id: "a", status: "in_progress", owner: { sessionID: "s1" } })
    const finished = activity({ jobID: "j1", sessionID: "s1", status: "completed" })
    expect(matchStageActivities([s], [finished]).get("a")?.stale).toBe(true)
  })

  test("assigns a shared owner session to the stage with the smaller order", () => {
    const first = stage({ id: "b", order: 1, owner: { sessionID: "s1" } })
    const second = stage({ id: "a", order: 0, owner: { sessionID: "s1" } })
    const running = activity({ jobID: "j1", sessionID: "s1" })
    const matches = matchStageActivities([first, second], [running])
    expect(matches.get("a")?.running).toEqual([running])
    expect(matches.get("b")?.running).toEqual([])
  })
})

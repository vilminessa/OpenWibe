/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { ProjectCounts } from "../counts"
import type { SubagentActivity } from "../subagents"
import type { RoadmapFile, RoadmapStage } from "./model"
import type { StageActivityMatch } from "./match"
import {
  allActivities,
  elapsedParts,
  filterStages,
  isClosed,
  resetStageOwner,
  runningCount,
  shortSession,
  stageElapsed,
  stageSession,
} from "./ui"

function stage(id: string, status: RoadmapStage["status"], extra: Partial<RoadmapStage> = {}): RoadmapStage {
  return { id, title: id, status, order: 0, updatedAt: "2026-01-01T00:00:00.000Z", ...extra }
}

function activity(sessionID: string, status: SubagentActivity["status"] = "running"): SubagentActivity {
  return { jobID: `job-${sessionID}`, parentSessionID: "parent", sessionID, status }
}

function match(stageID: string, running: SubagentActivity[] = [], finished: SubagentActivity[] = []): StageActivityMatch {
  return { stageID, running, finished, stale: false }
}

describe("filterStages", () => {
  const stages = [
    stage("a", "planned"),
    stage("b", "in_progress"),
    stage("c", "review"),
    stage("d", "blocked"),
    stage("e", "done"),
    stage("f", "cancelled"),
  ]

  test("all keeps every stage", () => {
    expect(filterStages(stages, "all").map((entry) => entry.id)).toEqual(["a", "b", "c", "d", "e", "f"])
  })

  test("running covers in progress and review", () => {
    expect(filterStages(stages, "running").map((entry) => entry.id)).toEqual(["b", "c"])
  })

  test("done and blocked take their own status", () => {
    expect(filterStages(stages, "done").map((entry) => entry.id)).toEqual(["e"])
    expect(filterStages(stages, "blocked").map((entry) => entry.id)).toEqual(["d"])
  })

  test("cancelled shows only under all", () => {
    for (const filter of ["running", "done", "blocked"] as const) {
      expect(filterStages(stages, filter).some((entry) => entry.id === "f")).toBe(false)
    }
  })

  test("does not modify the input", () => {
    const copy = [...stages]
    filterStages(stages, "all")
    expect(stages).toEqual(copy)
  })
})

describe("isClosed", () => {
  test("is true for done and cancelled", () => {
    expect(isClosed(stage("a", "done"))).toBe(true)
    expect(isClosed(stage("a", "cancelled"))).toBe(true)
  })

  test("is false for every status that still takes work", () => {
    for (const status of ["planned", "in_progress", "blocked", "review"] as const) {
      expect(isClosed(stage("a", status))).toBe(false)
    }
  })
})

describe("allActivities", () => {
  test("flattens every worktree bucket", () => {
    const counts: ProjectCounts = {
      total: 2,
      byWorktree: new Map([
        ["C:/a", [activity("s1")]],
        ["", [activity("s2")]],
      ]),
    }
    expect(allActivities(counts).map((entry) => entry.sessionID)).toEqual(["s1", "s2"])
  })

  test("is empty without activities", () => {
    expect(allActivities({ total: 0, byWorktree: new Map() })).toEqual([])
  })
})

describe("runningCount", () => {
  test("counts running activities", () => {
    expect(runningCount(match("a", [activity("s1"), activity("s2")]))).toBe(2)
  })

  test("is zero without a match", () => {
    expect(runningCount(undefined)).toBe(0)
  })
})

describe("stageSession", () => {
  test("prefers a running agent's session", () => {
    const owner = stage("a", "in_progress", { owner: { sessionID: "owner" } })
    expect(stageSession(owner, match("a", [activity("running")], [activity("done", "completed")]))).toBe("running")
  })

  test("falls back to the owner's session", () => {
    const owner = stage("a", "in_progress", { owner: { sessionID: "owner" } })
    expect(stageSession(owner, match("a"))).toBe("owner")
  })

  test("falls back to the last finished agent's session", () => {
    expect(stageSession(stage("a", "review"), match("a", [], [activity("done", "completed")]))).toBe("done")
  })

  test("is undefined when the stage never had a session", () => {
    expect(stageSession(stage("a", "planned"), undefined)).toBeUndefined()
  })
})

describe("shortSession", () => {
  test("drops the ses_ prefix", () => {
    expect(shortSession("ses_abc123")).toBe("abc123")
    expect(shortSession("ses-abc123")).toBe("abc123")
  })

  test("shortens a long id with an ellipsis", () => {
    expect(shortSession("abcdefghijkl")).toBe("abcdefgh…")
  })

  test("keeps an already short id", () => {
    expect(shortSession("abc")).toBe("abc")
  })
})

describe("stageElapsed", () => {
  const now = Date.parse("2026-01-01T01:00:00.000Z")

  test("runs from the status change to now while unfinished", () => {
    const entry = stage("a", "in_progress", { statusChangedAt: "2026-01-01T00:59:00.000Z" })
    expect(stageElapsed(entry, now)).toBe(60_000)
  })

  test("ends at the finish time when finished", () => {
    const entry = stage("a", "done", {
      statusChangedAt: "2026-01-01T00:30:00.000Z",
      finishedAt: "2026-01-01T00:50:00.000Z",
    })
    expect(stageElapsed(entry, now)).toBe(20 * 60_000)
  })

  test("falls back to the claim time, then the update time", () => {
    expect(stageElapsed(stage("a", "in_progress", { owner: { claimedAt: "2026-01-01T00:58:00.000Z" } }), now)).toBe(
      2 * 60_000,
    )
    expect(stageElapsed(stage("a", "planned", { updatedAt: "2026-01-01T00:45:00.000Z" }), now)).toBe(15 * 60_000)
  })

  test("is undefined without a parseable time", () => {
    expect(stageElapsed(stage("a", "planned", { updatedAt: "not a time" }), now)).toBeUndefined()
  })

  test("never goes negative", () => {
    const entry = stage("a", "in_progress", { statusChangedAt: "2026-01-01T02:00:00.000Z" })
    expect(stageElapsed(entry, now)).toBe(0)
  })
})

describe("elapsedParts", () => {
  test("picks the largest whole unit", () => {
    expect(elapsedParts(12_000)).toEqual({ value: 12, unit: "s" })
    expect(elapsedParts(3 * 60_000)).toEqual({ value: 3, unit: "m" })
    expect(elapsedParts(5 * 3_600_000)).toEqual({ value: 5, unit: "h" })
    expect(elapsedParts(2 * 86_400_000)).toEqual({ value: 2, unit: "d" })
  })

  test("floors the value and clamps negatives", () => {
    expect(elapsedParts(61_000)).toEqual({ value: 1, unit: "m" })
    expect(elapsedParts(-5)).toEqual({ value: 0, unit: "s" })
  })
})

describe("resetStageOwner", () => {
  const roadmap: RoadmapFile = {
    version: 1,
    stages: [
      stage("a", "in_progress", { owner: { sessionID: "ses_1", agent: "worker" }, statusChangedAt: "old" }),
      stage("b", "blocked", { owner: { sessionID: "ses_2" } }),
    ],
  }

  test("clears the owner and plans an in-progress stage", () => {
    const next = resetStageOwner(roadmap, "a", "now")
    expect(next?.stages[0]?.owner).toBeUndefined()
    expect(next?.stages[0]?.status).toBe("planned")
    expect(next?.stages[0]?.statusChangedAt).toBe("now")
    expect(next?.stages[0]?.updatedAt).toBe("now")
  })

  test("keeps the status of a stage that is not in progress", () => {
    const next = resetStageOwner(roadmap, "b", "now")
    expect(next?.stages[1]?.owner).toBeUndefined()
    expect(next?.stages[1]?.status).toBe("blocked")
    expect(next?.stages[1]?.statusChangedAt).toBeUndefined()
  })

  test("leaves the other stages and the input alone", () => {
    const next = resetStageOwner(roadmap, "a", "now")
    expect(next?.stages[1]).toEqual(roadmap.stages[1])
    expect(roadmap.stages[0]?.owner).toEqual({ sessionID: "ses_1", agent: "worker" })
  })

  test("is undefined for a missing stage", () => {
    expect(resetStageOwner(roadmap, "zzz", "now")).toBeUndefined()
  })
})

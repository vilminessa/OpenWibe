/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { RoadmapFile, RoadmapStage, StageStatus } from "./model"
import { addStage, claimStage, finishStage, patchStage, releaseStage } from "./claim"

const NOW = "2026-02-02T00:00:00.000Z"
const LATER = "2026-02-03T00:00:00.000Z"

function stage(overrides: Partial<RoadmapStage> = {}): RoadmapStage {
  return { id: "a", title: "A", status: "planned", order: 0, updatedAt: "2026-01-01T00:00:00.000Z", ...overrides }
}

function roadmap(...stages: RoadmapStage[]): RoadmapFile {
  return { version: 1, stages }
}

function snapshot(value: unknown): string {
  return JSON.stringify(value)
}

describe("claimStage", () => {
  test("claims a planned stage for a session", () => {
    const input = roadmap(stage())
    const result = claimStage(input, { stageID: "a", sessionID: "s1", agent: "explore", jobID: "j1", now: NOW })
    if (!result.ok) throw new Error(result.reason)
    expect(result.stage.status).toBe("in_progress")
    expect(result.stage.owner).toEqual({ sessionID: "s1", agent: "explore", jobID: "j1", claimedAt: NOW })
    expect(result.stage.updatedAt).toBe(NOW)
    expect(result.stage.statusChangedAt).toBe(NOW)
    expect(result.roadmap.stages[0]).toEqual(result.stage)
  })

  test("reports a missing stage", () => {
    expect(claimStage(roadmap(), { stageID: "a", now: NOW })).toEqual({ ok: false, reason: "missing" })
  })

  test("refuses a stage owned by another session", () => {
    const input = roadmap(stage({ owner: { sessionID: "s1" } }))
    expect(claimStage(input, { stageID: "a", sessionID: "s2", now: NOW })).toEqual({ ok: false, reason: "owned" })
    expect(claimStage(input, { stageID: "a", now: NOW })).toEqual({ ok: false, reason: "owned" })
  })

  test("lets the same session claim again and only refreshes the claim time", () => {
    const first = claimStage(roadmap(stage()), { stageID: "a", sessionID: "s1", now: NOW })
    if (!first.ok) throw new Error(first.reason)
    const second = claimStage(first.roadmap, { stageID: "a", sessionID: "s1", now: LATER })
    if (!second.ok) throw new Error(second.reason)
    expect(second.stage.owner?.claimedAt).toBe(LATER)
    expect(second.stage.updatedAt).toBe(LATER)
    expect(second.stage.statusChangedAt).toBe(NOW)
  })

  test("claims a stage an agent owns without a session", () => {
    const input = roadmap(stage({ owner: { agent: "explore" } }))
    const result = claimStage(input, { stageID: "a", sessionID: "s1", now: NOW })
    if (!result.ok) throw new Error(result.reason)
    expect(result.stage.owner).toEqual({ agent: "explore", sessionID: "s1", claimedAt: NOW })
  })

  test("refuses a done or cancelled stage", () => {
    for (const status of ["done", "cancelled"] as const) {
      expect(claimStage(roadmap(stage({ status })), { stageID: "a", sessionID: "s1", now: NOW })).toEqual({
        ok: false,
        reason: "closed",
      })
    }
  })

  test("clears a finished time when reclaiming a review stage", () => {
    const input = roadmap(stage({ status: "review", finishedAt: NOW }))
    const result = claimStage(input, { stageID: "a", sessionID: "s1", now: LATER })
    if (!result.ok) throw new Error(result.reason)
    expect("finishedAt" in result.stage).toBe(false)
  })

  test("does not modify the input", () => {
    const input = roadmap(stage())
    const before = snapshot(input)
    claimStage(input, { stageID: "a", sessionID: "s1", now: NOW })
    expect(snapshot(input)).toBe(before)
  })
})

describe("finishStage", () => {
  test("moves an owned stage to review", () => {
    const input = roadmap(stage({ status: "in_progress", owner: { sessionID: "s1" } }))
    const result = finishStage(input, { stageID: "a", sessionID: "s1", status: "review", now: LATER })
    if (!result.ok) throw new Error(result.reason)
    expect(result.stage.status).toBe("review")
    expect(result.stage.statusChangedAt).toBe(LATER)
    expect(result.stage.updatedAt).toBe(LATER)
    expect(result.stage.finishedAt).toBeUndefined()
  })

  test("records the finish time only for done", () => {
    const input = roadmap(stage({ status: "in_progress", owner: { sessionID: "s1" } }))
    const done = finishStage(input, { stageID: "a", sessionID: "s1", status: "done", now: LATER })
    if (!done.ok) throw new Error(done.reason)
    expect(done.stage.finishedAt).toBe(LATER)
    const blocked = finishStage(input, { stageID: "a", sessionID: "s1", status: "blocked", now: LATER })
    if (!blocked.ok) throw new Error(blocked.reason)
    expect(blocked.stage.finishedAt).toBeUndefined()
  })

  test("replaces the notes when given", () => {
    const input = roadmap(stage({ status: "in_progress", owner: { sessionID: "s1" }, notes: "old" }))
    const result = finishStage(input, { stageID: "a", sessionID: "s1", status: "review", notes: "new", now: LATER })
    if (!result.ok) throw new Error(result.reason)
    expect(result.stage.notes).toBe("new")
  })

  test("keeps the notes when not given", () => {
    const input = roadmap(stage({ status: "in_progress", owner: { sessionID: "s1" }, notes: "old" }))
    const result = finishStage(input, { stageID: "a", sessionID: "s1", status: "review", now: LATER })
    if (!result.ok) throw new Error(result.reason)
    expect(result.stage.notes).toBe("old")
  })

  test("reports missing, owned and closed stages", () => {
    const owned = roadmap(stage({ status: "in_progress", owner: { sessionID: "s1" } }))
    expect(finishStage(roadmap(), { stageID: "a", status: "review", now: NOW })).toEqual({
      ok: false,
      reason: "missing",
    })
    expect(finishStage(owned, { stageID: "a", sessionID: "s2", status: "review", now: NOW })).toEqual({
      ok: false,
      reason: "owned",
    })
    expect(finishStage(owned, { stageID: "a", status: "review", now: NOW })).toEqual({
      ok: false,
      reason: "owned",
    })
    expect(finishStage(roadmap(stage({ status: "done" })), { stageID: "a", status: "review", now: NOW })).toEqual({
      ok: false,
      reason: "closed",
    })
  })

  test("does not modify the input", () => {
    const input = roadmap(stage({ status: "in_progress", owner: { sessionID: "s1" } }))
    const before = snapshot(input)
    finishStage(input, { stageID: "a", sessionID: "s1", status: "done", now: LATER })
    expect(snapshot(input)).toBe(before)
  })
})

describe("releaseStage", () => {
  test("clears the owner and returns an in-progress stage to planned", () => {
    const input = roadmap(stage({ status: "in_progress", owner: { sessionID: "s1" }, statusChangedAt: NOW }))
    const result = releaseStage(input, { stageID: "a", sessionID: "s1", now: LATER })
    if (!result.ok) throw new Error(result.reason)
    expect(result.stage.owner).toBeUndefined()
    expect(result.stage.status).toBe("planned")
    expect(result.stage.statusChangedAt).toBe(LATER)
    expect(result.stage.updatedAt).toBe(LATER)
  })

  test("keeps a status other than in progress", () => {
    const input = roadmap(stage({ status: "blocked", owner: { sessionID: "s1" } }))
    const result = releaseStage(input, { stageID: "a", sessionID: "s1", now: LATER })
    if (!result.ok) throw new Error(result.reason)
    expect(result.stage.status).toBe("blocked")
  })

  test("reports missing, owned and closed stages", () => {
    const owned = roadmap(stage({ status: "in_progress", owner: { sessionID: "s1" } }))
    expect(releaseStage(roadmap(), { stageID: "a", now: NOW })).toEqual({ ok: false, reason: "missing" })
    expect(releaseStage(owned, { stageID: "a", sessionID: "s2", now: NOW })).toEqual({
      ok: false,
      reason: "owned",
    })
    expect(releaseStage(roadmap(stage({ status: "done" })), { stageID: "a", now: NOW })).toEqual({
      ok: false,
      reason: "closed",
    })
  })

  test("does not modify the input", () => {
    const input = roadmap(stage({ status: "in_progress", owner: { sessionID: "s1" } }))
    const before = snapshot(input)
    releaseStage(input, { stageID: "a", sessionID: "s1", now: LATER })
    expect(snapshot(input)).toBe(before)
  })
})

describe("addStage", () => {
  test("adds a planned stage with an id from the title", () => {
    const { roadmap: next, stage: added } = addStage(roadmap(), { title: "Build the Roadmap UI", now: NOW })
    expect(added.id).toBe("build-the-roadmap-ui")
    expect(added.status).toBe("planned")
    expect(added.order).toBe(0)
    expect(added.createdAt).toBe(NOW)
    expect(added.updatedAt).toBe(NOW)
    expect(next.stages).toEqual([added])
  })

  test("suffixes an id that is taken", () => {
    const first = addStage(roadmap(), { title: "Stage", now: NOW })
    const second = addStage(first.roadmap, { title: "Stage", now: NOW })
    const third = addStage(second.roadmap, { title: "stage", now: NOW })
    expect([first.stage.id, second.stage.id, third.stage.id]).toEqual(["stage", "stage-2", "stage-3"])
  })

  test("falls back to a generic id for a title without letters or digits", () => {
    expect(addStage(roadmap(), { title: "!!!", now: NOW }).stage.id).toBe("stage")
    expect(addStage(roadmap(), { title: "", now: NOW }).stage.id).toBe("stage")
  })

  test("keeps letters outside ASCII", () => {
    expect(addStage(roadmap(), { title: "Этап один", now: NOW }).stage.id).toBe("этап-один")
  })

  test("orders after the last stage unless an order is given", () => {
    const input = roadmap(stage({ id: "a", order: 5 }), stage({ id: "b", order: 2 }))
    expect(addStage(input, { title: "Next", now: NOW }).stage.order).toBe(6)
    expect(addStage(input, { title: "Next", order: 1, now: NOW }).stage.order).toBe(1)
  })

  test("keeps the description and phase when given", () => {
    const { stage: added } = addStage(roadmap(), { title: "A", description: "d", phase: "p", now: NOW })
    expect(added.description).toBe("d")
    expect(added.phase).toBe("p")
  })

  test("does not modify the input", () => {
    const input = roadmap(stage())
    const before = snapshot(input)
    addStage(input, { title: "New", now: NOW })
    expect(snapshot(input)).toBe(before)
  })
})

describe("patchStage", () => {
  test("edits the given fields", () => {
    const input = roadmap(stage())
    const next = patchStage(
      input,
      "a",
      { title: "B", description: "d", notes: "n", order: 4, phase: "p", status: "blocked" },
      LATER,
    )
    expect(next?.stages[0]).toEqual({
      id: "a",
      title: "B",
      description: "d",
      notes: "n",
      order: 4,
      phase: "p",
      status: "blocked",
      updatedAt: LATER,
      statusChangedAt: LATER,
    })
  })

  test("returns undefined for a missing stage", () => {
    expect(patchStage(roadmap(), "a", { title: "B" }, NOW)).toBeUndefined()
  })

  test("records the finish time when a stage becomes done", () => {
    const next = patchStage(roadmap(stage()), "a", { status: "done" }, LATER)
    expect(next?.stages[0].finishedAt).toBe(LATER)
    expect(next?.stages[0].statusChangedAt).toBe(LATER)
  })

  test("clears the finish time when a done stage reopens", () => {
    const input = roadmap(stage({ status: "done", finishedAt: NOW, statusChangedAt: NOW }))
    const next = patchStage(input, "a", { status: "review" }, LATER)
    expect(next?.stages[0].finishedAt).toBeUndefined()
    expect(next?.stages[0].statusChangedAt).toBe(LATER)
  })

  test("keeps the status change time when the status does not change", () => {
    const input = roadmap(stage({ status: "blocked", statusChangedAt: NOW }))
    const next = patchStage(input, "a", { status: "blocked", title: "B" }, LATER)
    expect(next?.stages[0].statusChangedAt).toBe(NOW)
    expect(next?.stages[0].updatedAt).toBe(LATER)
  })

  test("ignores an unknown status", () => {
    const input = roadmap(stage())
    const next = patchStage(input, "a", { status: "wat" as StageStatus }, LATER)
    expect(next?.stages[0].status).toBe("planned")
  })

  test("removes the phase with an empty string", () => {
    const input = roadmap(stage({ phase: "p" }))
    expect(patchStage(input, "a", { phase: "" }, NOW)?.stages[0].phase).toBeUndefined()
    expect(patchStage(input, "a", { phase: "q" }, NOW)?.stages[0].phase).toBe("q")
  })

  test("keeps unknown fields of the stage", () => {
    const input = roadmap(stage())
    ;(input.stages[0] as unknown as Record<string, unknown>).color = "red"
    const next = patchStage(input, "a", { title: "B" }, NOW)
    expect((next?.stages[0] as unknown as Record<string, unknown>).color).toBe("red")
  })

  test("does not modify the input", () => {
    const input = roadmap(stage({ phase: "p", finishedAt: NOW }))
    const before = snapshot(input)
    patchStage(input, "a", { status: "done", phase: "" }, LATER)
    expect(snapshot(input)).toBe(before)
  })
})

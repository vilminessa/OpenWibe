/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { LaneCommit } from "./lanes"
import { LANE_COLORS, layoutLanes } from "./lanes"

/** Commits from newest to oldest, as git log lists them. */
function history(...entries: [hash: string, parents: string[]][]): LaneCommit[] {
  return entries.map(([hash, parents]) => ({ hash, parents }))
}

describe("layoutLanes", () => {
  test("lays a linear history out in one lane", () => {
    const graph = layoutLanes(history(["a", ["b"]], ["b", ["c"]], ["c", []]))
    expect(graph.maxLanes).toBe(1)
    expect(graph.rows.map((row) => row.lane)).toEqual([0, 0, 0])
    expect(graph.rows[0].segments).toEqual([{ kind: "out", lane: 0 }])
    expect(graph.rows[1].segments).toEqual([
      { kind: "in", lane: 0 },
      { kind: "out", lane: 0 },
    ])
    expect(graph.rows[2].segments).toEqual([{ kind: "in", lane: 0 }])
  })

  test("keeps a merge commit's first parent in its lane and branches the second out", () => {
    const graph = layoutLanes(
      history(
        ["m", ["a", "b"]],
        ["a", ["c"]],
        ["b", ["c"]],
        ["c", []],
      ),
    )
    expect(graph.maxLanes).toBe(2)
    expect(graph.rows.map((row) => row.lane)).toEqual([0, 0, 1, 0])
    expect(graph.rows[0].segments).toContainEqual({ kind: "branch", from: 0, to: 1 })
    expect(graph.rows[1].segments).toContainEqual({ kind: "pass", lane: 1 })
    // Both branches wait for c: its row merges the right lane into the left one.
    expect(graph.rows[3].segments).toContainEqual({ kind: "merge", from: 1, to: 0 })
    expect(graph.rows[3].segments).toContainEqual({ kind: "in", lane: 0 })
  })

  test("gives a second tip its own lane and merges it where the histories join", () => {
    const graph = layoutLanes(history(["a", ["c"]], ["b", ["c"]], ["c", []]))
    expect(graph.rows.map((row) => row.lane)).toEqual([0, 1, 0])
    expect(graph.maxLanes).toBe(2)
    expect(graph.rows[1].segments).toContainEqual({ kind: "pass", lane: 0 })
    expect(graph.rows[1].segments).toContainEqual({ kind: "out", lane: 1 })
    expect(graph.rows[2].segments).toContainEqual({ kind: "merge", from: 1, to: 0 })
  })

  test("lays an octopus merge out in eight lanes", () => {
    const parents = Array.from({ length: 8 }, (_, index) => `p${index}`)
    const graph = layoutLanes([{ hash: "m", parents }])
    expect(graph.maxLanes).toBe(8)
    const row = graph.rows[0]
    expect(row.lane).toBe(0)
    expect(row.segments).toContainEqual({ kind: "out", lane: 0 })
    expect(row.segments.flatMap((segment) => (segment.kind === "branch" ? [segment.to] : []))).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ])
  })

  test("wraps colors by the palette length", () => {
    const parents = Array.from({ length: 9 }, (_, index) => `p${index}`)
    const graph = layoutLanes([{ hash: "m", parents }, { hash: "p8", parents: [] }])
    expect(graph.maxLanes).toBe(9)
    expect(graph.rows[1].lane).toBe(8)
    expect(graph.rows[1].color).toBe(8 % LANE_COLORS.length)
  })

  test("branches a second parent into the lane already waiting for it", () => {
    const graph = layoutLanes(
      history(
        ["m", ["a", "b"]],
        // A second tip waiting for b puts b in two lanes.
        ["n", ["b"]],
        // a's second parent is b, already in lane 1: the branch curves there instead of taking a new lane.
        ["a", ["c", "b"]],
      ),
    )
    expect(graph.maxLanes).toBe(3)
    expect(graph.rows[2].segments).toContainEqual({ kind: "branch", from: 0, to: 1 })
    expect(graph.rows[2].segments.filter((segment) => segment.kind === "branch")).toHaveLength(1)
  })

  test("merges every lane waiting for one commit into its own", () => {
    const graph = layoutLanes(
      history(
        ["m", ["a", "b"]],
        ["n", ["b"]],
        ["a", ["c"]],
        ["b", []],
      ),
    )
    expect(graph.rows[3].lane).toBe(1)
    expect(graph.rows[3].segments).toContainEqual({ kind: "merge", from: 2, to: 1 })
    expect(graph.rows[3].segments).toContainEqual({ kind: "in", lane: 1 })
  })

  test("keeps one lane for a commit whose parents repeat", () => {
    const graph = layoutLanes(history(["m", ["c", "c"]], ["c", []]))
    expect(graph.maxLanes).toBe(1)
    expect(graph.rows[0].segments).toEqual([{ kind: "out", lane: 0 }])
    expect(graph.rows[1].segments).toEqual([{ kind: "in", lane: 0 }])
  })

  test("handles an empty history", () => {
    expect(layoutLanes([])).toEqual({ rows: [], maxLanes: 0 })
  })
})

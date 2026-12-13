/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { StatsSession } from "./session-totals"
import { sessionTotals, topSessions } from "./session-totals"
import { totalTokens } from "./tokens"

const usage = (input: number): { input: number; output: number; reasoning: number; cache: { read: number; write: number } } => ({
  input,
  output: 0,
  reasoning: 0,
  cache: { read: 0, write: 0 },
})

const tree: StatsSession[] = [
  { id: "root", tokens: usage(10), cost: 1 },
  { id: "child", parentID: "root", tokens: usage(5), cost: 0.5 },
  { id: "grandchild", parentID: "child", tokens: usage(2), cost: 0.25 },
  { id: "sibling", parentID: "root", cost: 0.1 },
  { id: "orphan", parentID: "missing", tokens: usage(1), cost: 0.05 },
]

describe("sessionTotals", () => {
  test("sums each session's subtree", () => {
    const totals = sessionTotals(tree)
    expect(totalTokens(totals.get("root")!.tokens)).toBe(17)
    expect(totals.get("root")!.cost).toBeCloseTo(1.85)
    expect(totalTokens(totals.get("child")!.tokens)).toBe(7)
    expect(totals.get("child")!.cost).toBeCloseTo(0.75)
    expect(totalTokens(totals.get("grandchild")!.tokens)).toBe(2)
  })

  test("lists each subtree's sessions once", () => {
    const totals = sessionTotals(tree)
    expect(totals.get("root")!.members).toEqual(["root", "child", "grandchild", "sibling"])
    expect(totals.get("child")!.members).toEqual(["child", "grandchild"])
  })

  test("counts a session in its root's total exactly once", () => {
    const totals = sessionTotals(tree)
    const summed = topSessions(tree)
      .map((id) => totals.get(id)!)
      .reduce((sum, entry) => sum + totalTokens(entry.tokens), 0)
    expect(summed).toBe(18)
  })

  test("treats a session whose parent is missing as a root", () => {
    expect(sessionTotals(tree).get("orphan")!.members).toEqual(["orphan"])
  })

  test("keeps a session without usage at zeros", () => {
    const totals = sessionTotals([{ id: "bare" }])
    expect(totals.get("bare")).toEqual({
      tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      cost: 0,
      members: ["bare"],
    })
  })

  test("terminates on a parent loop", () => {
    const totals = sessionTotals([
      { id: "a", parentID: "b", tokens: usage(1) },
      { id: "b", parentID: "a", tokens: usage(2) },
    ])
    expect([...totals.keys()].sort()).toEqual(["a", "b"])
  })
})

describe("topSessions", () => {
  test("lists sessions without a parent or with a parent outside the store", () => {
    expect(topSessions(tree)).toEqual(["root", "orphan"])
  })

  test("is empty without sessions", () => {
    expect(topSessions([])).toEqual([])
  })
})

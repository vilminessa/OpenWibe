/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { stepTouchesWorktree } from "./file-events"

const worktree = "C:/proj/wt"

describe("stepTouchesWorktree", () => {
  test("relative files resolve from the event's directory", () => {
    expect(stepTouchesWorktree(worktree, { directory: worktree, files: ["src/a.ts"] })).toBe(true)
    expect(stepTouchesWorktree(worktree, { directory: `${worktree}/src`, files: ["gui/a.ts"] })).toBe(true)
  })

  test("without a directory the shown worktree is the base", () => {
    expect(stepTouchesWorktree(worktree, { files: ["src/a.ts"] })).toBe(true)
    expect(stepTouchesWorktree(worktree, { directory: "", files: ["src/a.ts"] })).toBe(true)
  })

  test("absolute files are checked as they are", () => {
    expect(stepTouchesWorktree(worktree, { directory: "C:/elsewhere", files: ["C:\\Proj\\WT\\src\\a.ts"] })).toBe(true)
    expect(stepTouchesWorktree(worktree, { files: ["C:/proj/wt2/a.ts"] })).toBe(false)
  })

  test("a nested worktree matches from either side", () => {
    // The event's directory is the project root above the shown worktree.
    expect(stepTouchesWorktree("C:/proj/wt-a", { directory: "C:/proj", files: ["wt-a/src/a.ts"] })).toBe(true)
    // The event's directory is a subdirectory of the shown worktree.
    expect(stepTouchesWorktree("C:/proj", { directory: "C:/proj/wt-a", files: ["src/a.ts"] })).toBe(true)
    // The location alone is not enough: the file must land in the shown worktree.
    expect(stepTouchesWorktree("C:/proj/wt-a", { directory: "C:/proj", files: ["wt-b/src/a.ts"] })).toBe(false)
  })

  test("another worktree's directory does not count", () => {
    expect(stepTouchesWorktree("C:/proj/wt-a", { directory: "C:/proj/wt-b", files: ["src/a.ts"] })).toBe(false)
    // Segment boundaries: a sibling with the worktree's name as a prefix is outside.
    expect(stepTouchesWorktree("C:/proj/wt", { directory: "C:/proj/wt-other", files: ["a.ts"] })).toBe(false)
  })

  test("an event without files has nothing to refresh", () => {
    expect(stepTouchesWorktree(worktree, {})).toBe(false)
    expect(stepTouchesWorktree(worktree, { directory: worktree })).toBe(false)
    expect(stepTouchesWorktree(worktree, { files: [] })).toBe(false)
  })

  test("resolves dot segments and cannot walk out of the worktree", () => {
    expect(stepTouchesWorktree(worktree, { directory: `${worktree}/src`, files: ["../gui/a.ts"] })).toBe(true)
    expect(stepTouchesWorktree(worktree, { directory: worktree, files: ["../other/a.ts"] })).toBe(false)
  })

  test("decides each event of a burst on its own", () => {
    const events = [
      { directory: worktree, files: ["src/a.ts"] },
      { directory: worktree },
      { directory: "C:/proj/wt-b", files: ["b.ts"] },
      { directory: "C:/proj", files: ["wt/src/c.ts"] },
    ]
    expect(events.map((event) => stepTouchesWorktree(worktree, event))).toEqual([true, false, false, true])
  })

  test("an unselected worktree refreshes nothing", () => {
    expect(stepTouchesWorktree("", { files: ["a.ts"] })).toBe(false)
  })
})

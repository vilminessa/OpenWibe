/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { collectWorktrees, isPathInside, matchWorktree, normalizePath } from "./worktrees"

describe("normalizePath", () => {
  test("folds case, separators and trailing slashes", () => {
    expect(normalizePath("C:\\Projs\\OpenWibe\\")).toBe("c:/projs/openwibe")
  })

  test("collapses duplicate separators", () => {
    expect(normalizePath("C:/Projs//OpenWibe///src")).toBe("c:/projs/openwibe/src")
  })

  test("keeps roots", () => {
    expect(normalizePath("C:\\")).toBe("c:/")
    expect(normalizePath("/")).toBe("/")
  })

  test("is idempotent", () => {
    const once = normalizePath("C:\\Projs\\\\OpenWibe\\")
    expect(normalizePath(once)).toBe(once)
  })

  test("keeps the double slash of UNC paths", () => {
    expect(normalizePath("\\\\Server\\Share\\Dir\\")).toBe("//server/share/dir")
  })

  test("keeps an empty path empty", () => {
    expect(normalizePath("")).toBe("")
  })
})

describe("isPathInside", () => {
  test("accepts a nested path regardless of case and separators", () => {
    expect(isPathInside("C:\\Proj\\WT", "c:/proj/wt/src/a.ts")).toBe(true)
  })

  test("accepts an equal path", () => {
    expect(isPathInside("C:/Proj/WT/", "c:\\proj\\wt")).toBe(true)
  })

  test("respects segment boundaries", () => {
    expect(isPathInside("C:/proj/wt", "C:/proj/wt2")).toBe(false)
    expect(isPathInside("C:/proj/wt", "C:/proj/wt2/a.ts")).toBe(false)
  })

  test("rejects unrelated paths", () => {
    expect(isPathInside("C:/proj/a", "C:/proj/b")).toBe(false)
    expect(isPathInside("C:/proj", "D:/proj")).toBe(false)
  })

  test("rejects empty paths", () => {
    expect(isPathInside("", "C:/proj")).toBe(false)
    expect(isPathInside("C:/proj", "")).toBe(false)
  })
})

describe("matchWorktree", () => {
  const candidates = ["C:/proj", "C:/proj/wt", "C:/proj/wt/feature"]

  test("picks the longest matching prefix", () => {
    expect(matchWorktree("C:\\Proj\\WT\\feature\\src", candidates)).toBe("C:/proj/wt/feature")
    expect(matchWorktree("C:/proj/wt/src", candidates)).toBe("C:/proj/wt")
    expect(matchWorktree("C:/proj/src", candidates)).toBe("C:/proj")
  })

  test("returns the candidate's own spelling", () => {
    expect(matchWorktree("c:/proj/wt/a", ["C:\\Proj\\WT"])).toBe("C:\\Proj\\WT")
  })

  test("matches an exact directory", () => {
    expect(matchWorktree("C:/proj/wt", candidates)).toBe("C:/proj/wt")
  })

  test("returns undefined without a match", () => {
    expect(matchWorktree("C:/other", candidates)).toBeUndefined()
    expect(matchWorktree("C:/project", candidates)).toBeUndefined()
    expect(matchWorktree("C:/proj", [])).toBeUndefined()
  })

  test("falls back to the project root for a sibling directory", () => {
    expect(matchWorktree("C:/proj/wt2", candidates)).toBe("C:/proj")
  })
})

describe("collectWorktrees", () => {
  test("main worktree first, then worktrees and sandboxes", () => {
    expect(
      collectWorktrees({
        worktree: "C:/proj",
        worktrees: [{ directory: "C:/proj/wt" }],
        sandboxes: ["C:/proj/sandbox"],
      }),
    ).toEqual(["C:/proj", "C:/proj/wt", "C:/proj/sandbox"])
  })

  test("deduplicates by normalized path and keeps the first spelling", () => {
    expect(
      collectWorktrees({
        worktree: "C:/Proj",
        worktrees: [{ directory: "c:\\proj\\" }, { directory: "C:/proj/wt" }],
        sandboxes: ["C:\\PROJ\\WT\\", "C:/other"],
      }),
    ).toEqual(["C:/Proj", "C:/proj/wt", "C:/other"])
  })

  test("keeps the main worktree first even when it is also listed", () => {
    expect(
      collectWorktrees({ worktree: "C:/proj", worktrees: [{ directory: "C:/proj" }, { directory: "C:/other" }] }),
    ).toEqual(["C:/proj", "C:/other"])
  })

  test("handles a missing project or missing fields", () => {
    expect(collectWorktrees(undefined)).toEqual([])
    expect(collectWorktrees({})).toEqual([])
    expect(collectWorktrees({ sandboxes: ["C:/s"] })).toEqual(["C:/s"])
  })
})

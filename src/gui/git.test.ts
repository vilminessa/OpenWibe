/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { aggregate, relativePath, statusMap } from "./git"
import type { VcsFileStatusLike } from "./git"

const files: VcsFileStatusLike[] = [
  { file: "src/a.ts", status: "modified", additions: 10, deletions: 2 },
  { file: "src/new.ts", status: "added", additions: 5 },
  { file: "old.ts", status: "deleted", deletions: 7 },
  { file: "src/b.ts", status: "modified" },
]

describe("statusMap", () => {
  test("maps each file with counts defaulting to zero", () => {
    const changes = statusMap(files)
    expect(changes.get("src/a.ts")).toEqual({ status: "modified", additions: 10, deletions: 2 })
    expect(changes.get("src/new.ts")).toEqual({ status: "added", additions: 5, deletions: 0 })
    expect(changes.get("old.ts")).toEqual({ status: "deleted", additions: 0, deletions: 7 })
    expect(changes.get("src/b.ts")).toEqual({ status: "modified", additions: 0, deletions: 0 })
  })

  test("is empty without files", () => {
    expect(statusMap([]).size).toBe(0)
  })
})

describe("aggregate", () => {
  test("counts statuses and sums lines", () => {
    expect(aggregate(files)).toEqual({ added: 1, deleted: 1, modified: 2, additions: 15, deletions: 9 })
  })

  test("is zeroed without files", () => {
    expect(aggregate([])).toEqual({ added: 0, deleted: 0, modified: 0, additions: 0, deletions: 0 })
  })
})

describe("relativePath", () => {
  test("returns the path under the root with forward slashes", () => {
    expect(relativePath("C:/proj", "C:/proj/src/a.ts")).toBe("src/a.ts")
    expect(relativePath("C:\\proj\\", "C:\\proj\\src\\gui\\git.ts")).toBe("src/gui/git.ts")
  })

  test("keeps the original case of the relative part", () => {
    expect(relativePath("C:/Proj", "c:/proj/Src/App.ts")).toBe("Src/App.ts")
  })

  test("returns an empty string for the root itself", () => {
    expect(relativePath("C:/proj/", "C:\\Proj")).toBe("")
  })

  test("returns undefined outside the root", () => {
    expect(relativePath("C:/proj", "C:/other/a.ts")).toBeUndefined()
    expect(relativePath("C:/proj/wt", "C:/proj/wt2/a.ts")).toBeUndefined()
    expect(relativePath("", "C:/proj/a.ts")).toBeUndefined()
  })
})


/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { FileChange } from "../git"
import { OUTSIDE_WORKTREE } from "../counts"
import type { SubagentActivity } from "../subagents"
import {
  activityLabel,
  deltaTransition,
  diffLineKind,
  diffLines,
  directoryTotals,
  entryName,
  entryPath,
  entryRelative,
  errorMessage,
  groupActivities,
  mergeWorktrees,
  normalizeChanges,
  projectSource,
  shouldReset,
  sortActivities,
  statusLetter,
  treeCells,
  treeChildGuides,
  treeEntryPath,
  withCurrentWorktree,
  worktreeLabel,
  matchChange,
} from "./rows"

function activity(jobID: string, agent?: string, description?: string, directory?: string): SubagentActivity {
  return { jobID, parentSessionID: "parent", sessionID: `child-${jobID}`, agent, description, status: "running", directory }
}

describe("projectSource", () => {
  test("prefers the project, then the listed project, then the directory", () => {
    const project = { worktree: "C:/proj" }
    const listed = { worktree: "C:/listed" }
    expect(projectSource({ project, listedProject: listed, directory: "C:/dir" })).toBe(project)
    expect(projectSource({ listedProject: listed, directory: "C:/dir" })).toBe(listed)
    expect(projectSource({ directory: "C:/dir" })).toEqual({ worktree: "C:/dir" })
    expect(projectSource({ directory: "" })).toBeUndefined()
  })
})

describe("mergeWorktrees", () => {
  test("keeps local first and drops duplicates by normalized path", () => {
    expect(mergeWorktrees(["C:/proj", "C:/proj/wt-a"], ["c:\\proj", "C:/proj/wt-b"])).toEqual([
      "C:/proj",
      "C:/proj/wt-a",
      "C:/proj/wt-b",
    ])
  })

  test("drops empty entries and keeps the server's order", () => {
    expect(mergeWorktrees([], ["C:/b", "", "C:/a"])).toEqual(["C:/b", "C:/a"])
  })
})

describe("worktreeLabel", () => {
  test("is relative to the root with forward slashes", () => {
    expect(worktreeLabel("C:/proj", "C:\\proj\\worktrees\\wt-a")).toBe("worktrees/wt-a")
  })

  test("names the root by its last segment instead of a dot", () => {
    expect(worktreeLabel("C:/proj/", "C:\\Proj")).toBe("proj")
    expect(worktreeLabel("C:\\proj", "C:/proj")).toBe("proj")
  })

  test("keeps a directory outside the root whole", () => {
    expect(worktreeLabel("C:/proj", "D:\\elsewhere")).toBe("D:/elsewhere")
  })
})

describe("activityLabel", () => {
  test("shows a directory inside the root relative to it", () => {
    expect(activityLabel("C:/proj", activity("a", undefined, undefined, "C:\\proj\\worktrees\\wt-a\\src"))).toBe(
      "worktrees/wt-a/src",
    )
  })

  test("names the root itself instead of a dot", () => {
    expect(activityLabel("C:/proj", activity("a", undefined, undefined, "C:/proj"))).toBe("proj")
    expect(activityLabel("C:\\proj\\", activity("a", undefined, undefined, "C:/Proj"))).toBe("proj")
  })

  test("shortens a directory outside the root to its last segments", () => {
    expect(activityLabel("C:/proj", activity("a", undefined, undefined, "B:/elsewhere/deep/dir"))).toBe("deep/dir")
    expect(activityLabel("C:/proj", activity("a", undefined, undefined, "D:/elsewhere"))).toBe("D:/elsewhere")
  })

  test("does not treat a sibling with the same prefix as inside the root", () => {
    expect(activityLabel("C:/proj", activity("a", undefined, undefined, "C:/proj-other/src"))).toBe("proj-other/src")
  })

  test("has nothing to show without a directory", () => {
    expect(activityLabel("C:/proj", activity("a"))).toBeUndefined()
    expect(activityLabel("C:/proj", activity("a", undefined, undefined, ""))).toBeUndefined()
  })
})

describe("withCurrentWorktree", () => {
  test("adds the current directory when no worktree contains it", () => {
    expect(withCurrentWorktree(["C:/proj"], "D:/elsewhere")).toEqual(["D:/elsewhere", "C:/proj"])
  })

  test("does not repeat a directory a worktree contains", () => {
    expect(withCurrentWorktree(["C:/proj", "C:/proj/wt"], "C:/proj/wt/src")).toEqual(["C:/proj", "C:/proj/wt"])
  })

  test("is just the current directory without worktrees", () => {
    expect(withCurrentWorktree([], "C:/proj")).toEqual(["C:/proj"])
    expect(withCurrentWorktree([], "")).toEqual([])
  })
})

describe("sortActivities", () => {
  test("orders by agent, description, then job id", () => {
    const sorted = sortActivities([
      activity("3", "general", "b"),
      activity("2", "general", "a"),
      activity("4", undefined, "z"),
      activity("1", "build", "x"),
      activity("0", "general", "a"),
    ])
    expect(sorted.map((entry) => entry.jobID)).toEqual(["4", "1", "0", "2", "3"])
  })

  test("does not change the input", () => {
    const input = [activity("b", "z"), activity("a", "a")]
    sortActivities(input)
    expect(input.map((entry) => entry.jobID)).toEqual(["b", "a"])
  })
})

describe("groupActivities", () => {
  const worktrees = ["C:/proj", "C:/proj/wt-a"]

  test("files each activity under the most specific worktree", () => {
    const groups = groupActivities(
      [activity("root", undefined, undefined, "C:/proj/src"), activity("nested", undefined, undefined, "C:/proj/wt-a/x")],
      worktrees,
    )
    expect(groups.get("C:/proj")?.map((entry) => entry.jobID)).toEqual(["root"])
    expect(groups.get("C:/proj/wt-a")?.map((entry) => entry.jobID)).toEqual(["nested"])
  })

  test("keeps every worktree bucket and adds the outside one only when needed", () => {
    const empty = groupActivities([], worktrees)
    expect([...empty.keys()]).toEqual(worktrees)

    const outside = groupActivities([activity("out", undefined, undefined, "D:/other")], worktrees)
    expect(outside.get(OUTSIDE_WORKTREE)?.map((entry) => entry.jobID)).toEqual(["out"])
  })

  test("puts activities without a directory outside", () => {
    const groups = groupActivities([activity("unknown")], worktrees)
    expect(groups.get(OUTSIDE_WORKTREE)?.map((entry) => entry.jobID)).toEqual(["unknown"])
  })
})

describe("entryPath", () => {
  test("joins a relative entry with its directory", () => {
    expect(entryPath("src", "a.ts")).toBe("src/a.ts")
    expect(entryPath("src\\nested", "b.ts")).toBe("src/nested/b.ts")
  })

  test("keeps a path that already starts with the directory", () => {
    expect(entryPath("src", "src/a.ts")).toBe("src/a.ts")
    expect(entryPath("src", "src")).toBe("src")
  })

  test("returns the entry at the root", () => {
    expect(entryPath("", "a.ts")).toBe("a.ts")
    expect(entryPath("", ".\\a.ts")).toBe("a.ts")
  })

  test("keeps an absolute entry whole", () => {
    expect(entryPath("src", "C:\\proj\\src\\a.ts")).toBe("C:/proj/src/a.ts")
  })
})

describe("entryRelative", () => {
  test("makes an absolute entry relative to its directory", () => {
    expect(entryRelative("C:/proj", "C:/proj/src/a.ts")).toBe("src/a.ts")
  })

  test("keeps a relative entry", () => {
    expect(entryRelative("C:/proj", "src\\a.ts")).toBe("src/a.ts")
  })
})

describe("entryName", () => {
  test("is the last segment", () => {
    expect(entryName("src/a.ts")).toBe("a.ts")
    expect(entryName("src\\nested\\")).toBe("nested")
    expect(entryName("")).toBe("")
  })
})

describe("treeEntryPath", () => {
  test("drops trailing separators and dot segments", () => {
    expect(treeEntryPath("src\\gui\\")).toBe("src/gui")
    expect(treeEntryPath("./src//gui/")).toBe("src/gui")
    expect(treeEntryPath("")).toBe("")
  })

  test("keys a listed directory the same as a joined child path", () => {
    const listed = treeEntryPath(entryPath("src", entryRelative("C:/proj", "src\\gui\\")))
    const joined = treeEntryPath(entryPath("src", "gui"))
    expect(listed).toBe("src/gui")
    expect(joined).toBe(listed)
  })
})

describe("normalizeChanges and matchChange", () => {
  const change: FileChange = { status: "modified", additions: 2, deletions: 1 }

  test("matches regardless of separators and case", () => {
    const changes = normalizeChanges(new Map([["Src\\A.ts", change]]))
    expect(matchChange(changes, "src/a.ts")).toBe(change)
    expect(matchChange(changes, "src/b.ts")).toBeUndefined()
  })
})

describe("directoryTotals", () => {
  const change = (additions: number, deletions: number): FileChange => ({ status: "modified", additions, deletions })

  test("is empty without changes", () => {
    expect(directoryTotals(new Map()).size).toBe(0)
  })

  test("adds no entries for a file at the root", () => {
    expect(directoryTotals(new Map([["a.ts", change(3, 1)]])).size).toBe(0)
  })

  test("sums a nested file into every parent", () => {
    const totals = directoryTotals(new Map([["src/gui/x.ts", change(5, 2)]]))
    expect(totals.get("src")).toEqual({ additions: 5, deletions: 2 })
    expect(totals.get("src/gui")).toEqual({ additions: 5, deletions: 2 })
    expect(totals.size).toBe(2)
  })

  test("sums several files of one directory", () => {
    const totals = directoryTotals(
      new Map([
        ["src/a.ts", change(1, 2)],
        ["src/b.ts", change(3, 4)],
        ["src/gui/c.ts", change(10, 20)],
      ]),
    )
    expect(totals.get("src")).toEqual({ additions: 14, deletions: 26 })
    expect(totals.get("src/gui")).toEqual({ additions: 10, deletions: 20 })
  })

  test("merges spellings that differ in case or separators", () => {
    const totals = directoryTotals(
      new Map([
        ["Src\\Gui\\A.ts", change(1, 2)],
        ["src/gui/b.ts", change(3, 4)],
        ["SRC//other/./c.ts", change(5, 6)],
      ]),
    )
    expect(totals.get("src")).toEqual({ additions: 9, deletions: 12 })
    expect(totals.get("src/gui")).toEqual({ additions: 4, deletions: 6 })
    expect(totals.get("src/other")).toEqual({ additions: 5, deletions: 6 })
  })
})

describe("statusLetter", () => {
  test("maps each status to its letter", () => {
    expect(statusLetter("added")).toBe("A")
    expect(statusLetter("modified")).toBe("M")
    expect(statusLetter("deleted")).toBe("D")
  })
})

describe("deltaTransition", () => {
  test("an unchanged or first value leaves nothing to animate", () => {
    expect(deltaTransition(undefined, 3)).toEqual({ shown: 3, leaving: undefined })
    expect(deltaTransition(3, 3)).toEqual({ shown: 3, leaving: undefined })
  })

  test("a changed value shows the next one and leaves the previous one", () => {
    expect(deltaTransition(3, 5)).toEqual({ shown: 5, leaving: 3 })
    expect(deltaTransition(5, 3)).toEqual({ shown: 3, leaving: 5 })
  })

  test("zero is a leaving value too, though the counter does not draw it", () => {
    expect(deltaTransition(0, 0)).toEqual({ shown: 0, leaving: undefined })
    expect(deltaTransition(0, 4)).toEqual({ shown: 4, leaving: 0 })
    expect(deltaTransition(4, 0)).toEqual({ shown: 0, leaving: 4 })
  })
})

describe("shouldReset", () => {
  test("resets only when a known identity changes", () => {
    expect(shouldReset(undefined, "src/a.ts")).toBe(false)
    expect(shouldReset("src/a.ts", "src/a.ts")).toBe(false)
    expect(shouldReset("src/a.ts", "src/b.ts")).toBe(true)
  })
})

describe("errorMessage", () => {
  test("reads an error, a string or a message field", () => {
    expect(errorMessage(new Error("boom"))).toBe("boom")
    expect(errorMessage("plain")).toBe("plain")
    expect(errorMessage({ message: "field" })).toBe("field")
    expect(errorMessage(42)).toBe("42")
  })
})

describe("treeCells and treeChildGuides", () => {
  test("draws a cell per ancestor and an elbow for the row", () => {
    expect(treeCells([], false)).toEqual(["branch"])
    expect(treeCells([], true)).toEqual(["last"])
    expect(treeCells([true, false], true)).toEqual(["line", "blank", "last"])
  })

  test("children continue their parent's line only when it is not last", () => {
    expect(treeChildGuides([], false)).toEqual([true])
    expect(treeChildGuides([], true)).toEqual([false])
    expect(treeChildGuides([true, false], true)).toEqual([true, false, false])
  })
})

describe("diffLineKind and diffLines", () => {
  test("tells added, removed, hunk and meta lines apart", () => {
    expect(diffLineKind("+added")).toBe("add")
    expect(diffLineKind("-removed")).toBe("delete")
    expect(diffLineKind("@@ -1,2 +1,3 @@")).toBe("hunk")
    expect(diffLineKind("diff --git a/x b/x")).toBe("meta")
    expect(diffLineKind("index 123..456")).toBe("meta")
    expect(diffLineKind("+++ b/file.ts")).toBe("meta")
    expect(diffLineKind("--- a/file.ts")).toBe("meta")
    expect(diffLineKind("\\ No newline at end of file")).toBe("meta")
    expect(diffLineKind(" unchanged")).toBe("context")
  })

  test("keeps a removed line that starts with dashes removed", () => {
    expect(diffLineKind("---not a header")).toBe("delete")
  })

  test("splits a patch and drops the final newline's empty line", () => {
    expect(diffLines("+one\n-two\n context\n")).toEqual([
      { kind: "add", text: "+one" },
      { kind: "delete", text: "-two" },
      { kind: "context", text: " context" },
    ])
    expect(diffLines("")).toEqual([])
  })
})
